import { SignedFileHash } from '@diia-inhouse/diia-signature-service-client'
import { BadRequestError, ErrorType, NotFoundError } from '@diia-inhouse/errors'
import { HashedFile, Logger, SignedItem, UserActionHeaders } from '@diia-inhouse/types'

import AuthService from '#services/auth.js'
import { AuthSchemaCodes } from '#services/auth.types.js'
import FileService from '#services/file.js'

import { FopClosureApplication, FopClosureApplicationStatus, FopClosureApplicationStatuses } from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { AppConfig } from '#configs/config.types.js'
import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'

import FopClosureDataService from './data.js'
import FopClosureDiiaSignatureService from './diiaSignature.js'
import FopClosureEdrDataMapperService from './edrDataMapper.js'
import FopClosureFileService from './file.js'
import { FinalScreenCodes, NextSteps, ProcessCode, ProcessCodes } from './fopClosure.types.js'
import FopClosureRegistrationActionService from './registrationAction.js'
import FopClosureRestrictionService from './restriction.js'
import { ServiceRestrictions, SigningRestriction } from './restriction.types.js'
import {
    FileToSign,
    GetSignableHashedFilesParams,
    HashApplicationFilesParams,
    SaveApplicationSignatureParams,
    SaveApplicationSignatureResult,
    SignableHashedFiles,
    ValidateSignedItemsParams,
} from './signature.types.js'
import FopClosureWorkflowService from './workflow.js'

export default class FopClosureSignatureService {
    private readonly signableStatuses = [FopClosureApplicationStatuses.SignatureAwaiting]

    private readonly statusChangedStatuses: ReadonlySet<FopClosureApplicationStatus> = new Set([
        FopClosureApplicationStatuses.Draft,
        FopClosureApplicationStatuses.Cancelled,
    ])

    private readonly restrictionToProcessCodeRecord: Record<SigningRestriction, ProcessCode> = {
        [ServiceRestrictions.MissingTaxpayerCard]: ProcessCodes.RnokppNotVerified,
        [ServiceRestrictions.MissingIdentityDocuments]: ProcessCodes.MissingIdentityDocuments,
        [ServiceRestrictions.MissingNfc]: ProcessCodes.MissingNfc,
    }

    constructor(
        private readonly config: AppConfig,
        private readonly logger: Logger,
        private readonly fopClosureApplicationRepository: FopClosureApplicationRepository,
        private readonly fopClosureApplicationDataRepository: FopClosureApplicationDataRepository,
        private readonly authService: AuthService,
        private readonly fileService: FileService,
        private readonly fopClosureDataService: FopClosureDataService,
        private readonly fopClosureDiiaSignatureService: FopClosureDiiaSignatureService,
        private readonly fopClosureEdrDataMapperService: FopClosureEdrDataMapperService,
        private readonly fopClosureFileService: FopClosureFileService,
        private readonly fopClosureRegistrationActionService: FopClosureRegistrationActionService,
        private readonly fopClosureRestrictionService: FopClosureRestrictionService,
        private readonly fopClosureWorkflowService: FopClosureWorkflowService,
    ) {}

    async getSignableHashedFiles(params: GetSignableHashedFilesParams): Promise<SignableHashedFiles> {
        const { user, applicationId, processId, nfc, headers } = params
        const { identifier: userIdentifier } = user
        const { mobileUid } = headers
        const authStep = { processId, mobileUid, userIdentifier, schemaCode: AuthSchemaCodes.DiiaIdSigning }

        await this.authService.verifyUserAuthStepSuccessfulV2(authStep)

        const draftCheck = await this.fopClosureDataService.getDraftWithData({
            userIdentifier,
            applicationId,
            expectedStatuses: this.signableStatuses,
        })
        if (draftCheck.isStatusChanged) {
            return { processCode: ProcessCodes.ApplicationStatusChanged, hashedFiles: [] }
        }

        const { application, dataId, data } = draftCheck

        const restriction = await this.fopClosureRestrictionService.checkSigningRestriction(user, nfc)
        if (restriction) {
            return { processCode: this.restrictionToProcessCodeRecord[restriction], hashedFiles: [] }
        }

        const registrationActionCheck = await this.fopClosureRegistrationActionService.checkRegistrationAction(data.rnokpp)
        if (!registrationActionCheck.isAllowed) {
            return { processCode: registrationActionCheck.processCode, hashedFiles: [] }
        }

        const draft = await this.fopClosureApplicationRepository.setDraftRfId(userIdentifier, applicationId, registrationActionCheck.rfId)
        if (!draft) {
            return { processCode: ProcessCodes.ApplicationStatusChanged, hashedFiles: [] }
        }

        const hashedFiles = await this.hashApplicationFiles({ userIdentifier, application, dataId, data, headers })

        await this.authService.completeUserAuthStepsV2(authStep)

        return { hashedFiles, signAlgo: this.fopClosureDiiaSignatureService.signAlgo }
    }

    async saveApplicationSignature(params: SaveApplicationSignatureParams): Promise<SaveApplicationSignatureResult> {
        const { userIdentifier, applicationId, signedItems, headers } = params

        const application = await this.getOwnApplication(userIdentifier, applicationId)
        if (application.status !== FopClosureApplicationStatuses.SignatureAwaiting) {
            return await this.handleRepeatedSaving(application)
        }

        const { dataId, data } = await this.fopClosureDataService.getData(application)
        const { hashedFiles } = data
        if (!hashedFiles?.length) {
            return { processCode: ProcessCodes.ApplicationStatusChanged }
        }

        const applicationFileId = this.getApplicationFileId(application)

        await this.validateSignedItems({ userIdentifier, application, hashedFiles, signedItems, headers })

        await this.fopClosureApplicationDataRepository.update(dataId, { ...data, signedItems })

        const submittedApplication = await this.fopClosureApplicationRepository.markAsSending(
            userIdentifier,
            applicationId,
            applicationFileId,
        )
        if (!submittedApplication) {
            const currentApplication = await this.getOwnApplication(userIdentifier, applicationId)
            if (currentApplication.status === FopClosureApplicationStatuses.SignatureAwaiting) {
                return { processCode: ProcessCodes.ApplicationStatusChanged }
            }

            return await this.handleRepeatedSaving(currentApplication)
        }

        this.logger.info('Application moved to sending', { applicationId })

        await this.fopClosureWorkflowService.signalApplicationSigned(applicationId)

        return this.toFinalScreen()
    }

    private async handleRepeatedSaving(application: FopClosureApplication): Promise<SaveApplicationSignatureResult> {
        const { applicationId, status } = application

        if (this.statusChangedStatuses.has(status)) {
            return { processCode: ProcessCodes.ApplicationStatusChanged }
        }

        if (status === FopClosureApplicationStatuses.Sending) {
            await this.fopClosureWorkflowService.signalApplicationSigned(applicationId)
        }

        return this.toFinalScreen()
    }

    private async getOwnApplication(userIdentifier: string, applicationId: string): Promise<FopClosureApplication> {
        const application = await this.fopClosureApplicationRepository.findOwnByApplicationId(userIdentifier, applicationId)
        if (!application) {
            throw new NotFoundError('Application not found', undefined, ErrorType.Operated)
        }

        return application
    }

    private async hashApplicationFiles(params: HashApplicationFilesParams): Promise<HashedFile[]> {
        const { userIdentifier, application, dataId, data, headers } = params
        const { applicationId } = application

        const files = await this.getFilesToSign(application, data)
        const hashedFiles = this.config.fopClosure.signature.skipSignatureVerification
            ? files.map(({ name }) => ({ fileName: name, fileHash: 'mockHash' }))
            : await this.hashFiles(userIdentifier, applicationId, files, headers)

        await this.fopClosureApplicationDataRepository.update(dataId, { ...data, hashedFiles })

        return hashedFiles
    }

    private async hashFiles(
        userIdentifier: string,
        applicationId: string,
        files: FileToSign[],
        headers: UserActionHeaders,
    ): Promise<HashedFile[]> {
        const { mobileUid, platformType, platformVersion } = headers

        const { hashedFiles } = await this.fopClosureDiiaSignatureService.hashFilesToSignV3({
            applicationId,
            files,
            user: { identifier: userIdentifier, mobileUid, platformType, platformVersion },
        })

        return hashedFiles.map(({ name, hash }) => ({ fileName: name, fileHash: hash }))
    }

    private async getFilesToSign(application: FopClosureApplication, data: ApplicationData): Promise<FileToSign[]> {
        const { applicationId } = application
        const applicationFileId = this.getApplicationFileId(application)

        const applicationFileContent = await this.fileService.downloadFile(applicationFileId)

        return [
            {
                name: this.fopClosureFileService.getApplicationFileName(applicationId),
                file: applicationFileContent,
                isRequireInternalSign: true,
            },
            {
                name: this.fopClosureFileService.getOperationDataFileName(applicationId),
                file: this.fopClosureEdrDataMapperService.getOperationDataFile(data),
                isRequireInternalSign: true,
            },
        ]
    }

    private getApplicationFileId(application: FopClosureApplication): string {
        const { applicationFileId } = application
        if (!applicationFileId) {
            throw new BadRequestError('Application file not found', undefined, undefined, ErrorType.Operated)
        }

        return applicationFileId
    }

    private async validateSignedItems(params: ValidateSignedItemsParams): Promise<void> {
        const { userIdentifier, application, hashedFiles, signedItems, headers } = params
        const hashedFileNames = new Set(hashedFiles.map(({ fileName }) => fileName))
        const signedFileNames = new Set(signedItems.map(({ name }) => name))

        if (hashedFiles.length !== signedItems.length || signedFileNames.size !== signedItems.length) {
            throw new BadRequestError('Number of signed files does not match the hashed files', undefined, undefined, ErrorType.Operated)
        }

        for (const name of signedFileNames) {
            if (!hashedFileNames.has(name)) {
                throw new BadRequestError(`Signed file does not match a hashed file: ${name}`, undefined, undefined, ErrorType.Operated)
            }
        }

        if (this.config.fopClosure.signature.skipSignatureVerification) {
            return
        }

        const { applicationId } = application
        const { mobileUid, platformType, platformVersion } = headers

        await this.fopClosureDiiaSignatureService.validateHashSignatures({
            applicationId,
            files: this.toSignedFileHashes(hashedFiles, signedItems),
            user: { identifier: userIdentifier, mobileUid, platformType, platformVersion },
        })
    }

    private toSignedFileHashes(hashedFiles: HashedFile[], signedItems: SignedItem[]): SignedFileHash[] {
        const fileHashes = new Map(hashedFiles.map(({ fileName, fileHash }) => [fileName, fileHash]))

        return signedItems.map(({ name, signature }) => {
            const hash = fileHashes.get(name)
            if (!hash) {
                throw new BadRequestError(`Signed file not found: ${name}`, undefined, undefined, ErrorType.Operated)
            }

            return { name, hash, signature }
        })
    }

    private toFinalScreen(): SaveApplicationSignatureResult {
        return { nextStep: NextSteps.FinalScreen, code: FinalScreenCodes.FopClosureSuccess }
    }
}

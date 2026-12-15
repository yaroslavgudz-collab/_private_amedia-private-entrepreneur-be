import { ErrorType, NotFoundError } from '@diia-inhouse/errors'
import { DurationMs, Logger, UserTokenData } from '@diia-inhouse/types'
import type { Utils } from '@diia-inhouse/utils'

import FileService from '#services/file.js'

import {
    FopClosureApplication,
    FopClosureApplicationDraftStatuses,
    FopClosureApplicationHiddenStatuses,
    FopClosureApplicationNegativeResultStatuses,
    FopClosureApplicationStatus,
    FopClosureApplicationStatuses,
} from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { AppConfig } from '#configs/config.types.js'
import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'

import FopClosureExtractService from './extract.js'
import { ProcessCodes } from './fopClosure.types.js'
import FopClosureRestrictionService from './restriction.js'
import { ApplicantDetails, FopClosureApplicationDetails, FopClosureServiceInfo, GetServiceInfoParams } from './serviceInfo.types.js'

export default class FopClosureServiceInfoService {
    private readonly hiddenStatuses: ReadonlySet<FopClosureApplicationStatus> = new Set(FopClosureApplicationHiddenStatuses)

    private readonly draftStatuses: ReadonlySet<FopClosureApplicationStatus> = new Set(FopClosureApplicationDraftStatuses)

    private readonly negativeResultStatuses: ReadonlySet<FopClosureApplicationStatus> = new Set(FopClosureApplicationNegativeResultStatuses)

    constructor(
        private readonly logger: Logger,
        private readonly utils: Utils,
        private readonly config: AppConfig,
        private readonly fopClosureApplicationRepository: FopClosureApplicationRepository,
        private readonly fopClosureApplicationDataRepository: FopClosureApplicationDataRepository,
        private readonly fileService: FileService,
        private readonly fopClosureExtractService: FopClosureExtractService,
        private readonly fopClosureRestrictionService: FopClosureRestrictionService,
    ) {}

    async getServiceInfo(user: UserTokenData, params: GetServiceInfoParams): Promise<FopClosureServiceInfo> {
        const { identifier: userIdentifier } = user
        const { nfc, applicationId, newApplication } = params

        const latestApplication = await this.fopClosureApplicationRepository.findLatestByUserIdentifier(userIdentifier)

        if (applicationId && (await this.isNewerApplicationSubmitted(userIdentifier, applicationId, latestApplication))) {
            return { processCode: ProcessCodes.NewerApplicationSubmitted }
        }

        if (latestApplication && this.isApplicationShown(latestApplication.status, newApplication)) {
            const data = await this.getDataSafe(latestApplication)
            const isAccepted = latestApplication.status === FopClosureApplicationStatuses.Accepted

            const extractFileId = await this.getExtractFileId(latestApplication, data)
            if (isAccepted && !extractFileId) {
                return { processCode: ProcessCodes.EdrRegistryUnavailable }
            }

            const [applicationFileUrl, extractFileUrl] = await Promise.all([
                this.getApplicationFileUrlSafe(latestApplication),
                this.getExtractFileUrlSafe(latestApplication.applicationId, extractFileId),
            ])
            if (isAccepted && !extractFileUrl) {
                return { processCode: ProcessCodes.EdrRegistryUnavailable }
            }

            const applicant = this.getApplicant(user, data)

            return { application: this.toApplicationDetails(latestApplication, applicant, applicationFileUrl, extractFileUrl) }
        }

        const restriction = await this.fopClosureRestrictionService.checkServiceInfoRestriction(user, nfc)
        if (restriction) {
            return { restriction }
        }

        return { application: null }
    }

    private isApplicationShown(status: FopClosureApplicationStatus, newApplication?: boolean): boolean {
        if (this.hiddenStatuses.has(status)) {
            return false
        }

        return !newApplication || !this.negativeResultStatuses.has(status)
    }

    private async isNewerApplicationSubmitted(
        userIdentifier: string,
        applicationId: string,
        latestApplication: FopClosureApplication | null,
    ): Promise<boolean> {
        const application = await this.fopClosureApplicationRepository.findOwnByApplicationId(userIdentifier, applicationId)
        if (!application || !latestApplication) {
            throw new NotFoundError('Application not found', undefined, ErrorType.Operated)
        }

        const isLatestApplication = latestApplication.applicationId === applicationId
        if (isLatestApplication) {
            return false
        }

        return !this.hiddenStatuses.has(latestApplication.status)
    }

    private async getExtractFileId(application: FopClosureApplication, data: ApplicationData | undefined): Promise<string | undefined> {
        const { applicationId, status, extractFileId } = application
        if (status !== FopClosureApplicationStatuses.Accepted || extractFileId) {
            return extractFileId
        }

        const code = data?.code
        if (code === undefined) {
            this.logger.error('No EDR access code to fetch the extract', { applicationId })

            return
        }

        const fileContent = await this.getExtractSafe(code, applicationId)
        if (fileContent === undefined) {
            return
        }

        try {
            return await this.fopClosureExtractService.attachExtract(applicationId, fileContent)
        } catch (err) {
            this.logger.error('Failed to save the EDR extract', { err, applicationId })

            return
        }
    }

    private async getExtractSafe(code: number, applicationId: string): Promise<string | undefined> {
        try {
            return await this.fopClosureExtractService.getExtract(code, this.config.providers.edr.requestTimeoutMs)
        } catch (err) {
            this.logger.error('Failed to get the EDR extract', { err, applicationId })

            return
        }
    }

    private async getDataSafe({ dataId }: FopClosureApplication): Promise<ApplicationData | undefined> {
        return dataId ? await this.fopClosureApplicationDataRepository.getSafe(dataId) : undefined
    }

    private getApplicant(user: UserTokenData, data: ApplicationData | undefined): ApplicantDetails {
        if (data) {
            const { lastName, firstName, middleName, rnokpp } = data

            return { fullName: this.utils.application.getFullName(lastName, firstName, middleName), rnokpp }
        }

        return { fullName: this.utils.application.getUserFullName(user), rnokpp: user.itn }
    }

    private toApplicationDetails(
        application: FopClosureApplication,
        applicant: ApplicantDetails,
        applicationFileUrl: string | undefined,
        extractFileUrl: string | undefined,
    ): FopClosureApplicationDetails {
        const { draftTtlMs, statusTimeClosedMs } = this.config.fopClosure.application

        return {
            ...application,
            ...applicant,
            applicationFileUrl,
            extractFileUrl,
            draftTtlHours: draftTtlMs / DurationMs.Hour,
            extractStorageDays: statusTimeClosedMs / DurationMs.Day,
        }
    }

    private async getApplicationFileUrlSafe(application: FopClosureApplication): Promise<string | undefined> {
        const { applicationId, applicationFileId, status } = application
        if (!applicationFileId || this.draftStatuses.has(status)) {
            return
        }

        try {
            return await this.fileService.getPresignedUrl(applicationFileId)
        } catch (err) {
            this.logger.error('Failed to get the application file url', { err, applicationId })

            return
        }
    }

    private async getExtractFileUrlSafe(applicationId: string, extractFileId: string | undefined): Promise<string | undefined> {
        if (!extractFileId) {
            return
        }

        try {
            return await this.fileService.getPresignedUrl(extractFileId)
        } catch (err) {
            this.logger.error('Failed to get the extract file url', { err, applicationId })

            return
        }
    }
}

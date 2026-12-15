import { MongoDBErrorCode } from '@diia-inhouse/db'
import { Logger, UserTokenData } from '@diia-inhouse/types'
import type { Utils } from '@diia-inhouse/utils'

import {
    FopClosureApplication,
    FopClosureApplicationCreationBlockingStatuses,
    FopClosureApplicationNegativeResultStatus,
    FopClosureApplicationNegativeResultStatuses,
    FopClosureApplicationStatus,
} from '#models/fopClosureApplication.types.js'

import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'

import FopClosureClosingService from './closing.js'
import { CreateApplicationResult } from './creation.types.js'
import FopClosureDataService from './data.js'
import { NextSteps, ProcessCodes } from './fopClosure.types.js'
import FopClosureRegistrationActionService from './registrationAction.js'
import FopClosureRestrictionService from './restriction.js'
import { ApplicantRestrictionProcessCodes } from './restriction.types.js'
import FopClosureWorkflowService from './workflow.js'

export default class FopClosureCreationService {
    private readonly creationBlockingStatuses: ReadonlySet<FopClosureApplicationStatus> = new Set(
        FopClosureApplicationCreationBlockingStatuses,
    )

    private readonly negativeResultStatuses: ReadonlySet<FopClosureApplicationStatus> = new Set(FopClosureApplicationNegativeResultStatuses)

    constructor(
        private readonly utils: Utils,
        private readonly logger: Logger,
        private readonly fopClosureApplicationRepository: FopClosureApplicationRepository,
        private readonly fopClosureApplicationDataRepository: FopClosureApplicationDataRepository,
        private readonly fopClosureClosingService: FopClosureClosingService,
        private readonly fopClosureDataService: FopClosureDataService,
        private readonly fopClosureRegistrationActionService: FopClosureRegistrationActionService,
        private readonly fopClosureRestrictionService: FopClosureRestrictionService,
        private readonly fopClosureWorkflowService: FopClosureWorkflowService,
    ) {}

    async createApplication(user: UserTokenData): Promise<CreateApplicationResult> {
        const { identifier: userIdentifier, itn } = user

        const latestApplication = await this.fopClosureApplicationRepository.findLatestByUserIdentifier(userIdentifier)
        if (latestApplication && this.creationBlockingStatuses.has(latestApplication.status)) {
            return { processCode: ProcessCodes.ApplicationAlreadySubmitted }
        }

        const applicantRestriction = await this.fopClosureRestrictionService.checkApplicantRestriction(user)
        if (applicantRestriction) {
            return { processCode: ApplicantRestrictionProcessCodes[applicantRestriction] }
        }

        const registrationActionCheck = await this.fopClosureRegistrationActionService.checkRegistrationAction(itn)
        if (!registrationActionCheck.isAllowed) {
            return { processCode: registrationActionCheck.processCode }
        }

        if (latestApplication && this.isNegativeResultStatus(latestApplication.status)) {
            await this.fopClosureClosingService.closeApplication(latestApplication.applicationId, latestApplication.status)
        }

        const draft = await this.createDraft(user, registrationActionCheck.rfId)
        if (!draft) {
            return { processCode: ProcessCodes.ApplicationAlreadySubmitted }
        }

        const { applicationId } = draft

        try {
            await this.fopClosureWorkflowService.start(applicationId)
        } catch (err) {
            await this.rollbackCreatedDraftSafe(draft)

            throw err
        }

        return { nextStep: NextSteps.ApplicationClosureContacts, applicationId }
    }

    private async createDraft(user: UserTokenData, rfId: number): Promise<FopClosureApplication | null> {
        const { identifier: userIdentifier, lName, fName, mName, itn, phoneNumber, email } = user

        const dataId = await this.fopClosureApplicationDataRepository.create({
            lastName: lName,
            firstName: fName,
            middleName: mName,
            rnokpp: itn,
            phoneNumber,
            email,
        })

        try {
            const draft = await this.fopClosureApplicationRepository.createDraft(userIdentifier, dataId, rfId)

            this.logger.info('Draft application created', { applicationId: draft.applicationId })

            return draft
        } catch (err) {
            await this.fopClosureDataService.removeDataSafe(dataId)

            if (!this.isDuplicateKeyError(err)) {
                throw err
            }

            this.logger.info('Unfinished application was created by a concurrent request', { err })

            return null
        }
    }

    private async rollbackCreatedDraftSafe(draft: FopClosureApplication): Promise<void> {
        const { applicationId, userIdentifier, dataId } = draft

        try {
            await this.fopClosureApplicationRepository.deleteDraft(userIdentifier, applicationId)

            if (dataId) {
                await this.fopClosureApplicationDataRepository.remove(dataId)
            }
        } catch (err) {
            this.logger.error('Failed to roll back the created draft', { err, applicationId })
        }
    }

    private isNegativeResultStatus(status: FopClosureApplicationStatus): status is FopClosureApplicationNegativeResultStatus {
        return this.negativeResultStatuses.has(status)
    }

    private isDuplicateKeyError(err: unknown): boolean {
        const duplicateKeyCode: number = MongoDBErrorCode.DuplicateKey

        return this.utils.application.handleError(err, (apiError) => apiError.getCode() === duplicateKeyCode)
    }
}

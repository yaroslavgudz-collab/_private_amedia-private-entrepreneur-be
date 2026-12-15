import { DateTime } from 'luxon'

import { Types } from '@diia-inhouse/db'
import { NotFoundError } from '@diia-inhouse/errors'
import { Logger } from '@diia-inhouse/types'
import { activityInfo } from '@diia-inhouse/workflow/activity'
import { ApplicationFailure } from '@diia-inhouse/workflow/client'

import FopClosureCancellationService from '#services/fopClosure/cancellation.js'
import FopClosureClosingService from '#services/fopClosure/closing.js'
import FopClosureDataService from '#services/fopClosure/data.js'
import FopClosureExtractService from '#services/fopClosure/extract.js'
import FopClosureFileService from '#services/fopClosure/file.js'
import FopClosureNotificationService from '#services/fopClosure/notification.js'
import FopClosureSubmissionService from '#services/fopClosure/submission.js'
import FopClosureWorkflowService from '#services/fopClosure/workflow.js'

import {
    FopClosureApplicationClosableStatus,
    FopClosureApplicationClosableStatuses,
    FopClosureApplicationExpiredReasonCode,
    FopClosureApplicationReasonCodes,
    FopClosureApplicationStatus,
    FopClosureApplicationStatuses,
} from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { AppConfig } from '#configs/config.types.js'
import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'

import {
    AcceptApplicationArgs,
    ActivityFailureType,
    ActivityFailureTypes,
    ApplicationIdArgs,
    ApplicationSubmissionData,
    ExpireApplicationArgs,
    RejectApplicationArgs,
    SubmissionSignedFiles,
    SubmitApplicationResult,
} from './application.types.js'

export class FopClosureApplicationActivities {
    private readonly closableStatuses: ReadonlySet<FopClosureApplicationStatus> = new Set(FopClosureApplicationClosableStatuses)

    private readonly submissionFailureTypes: Record<FopClosureApplicationExpiredReasonCode, ActivityFailureType> = {
        [FopClosureApplicationReasonCodes.SendingFailed]: ActivityFailureTypes.SubmissionFailed,
        [FopClosureApplicationReasonCodes.SendingUnconfirmed]: ActivityFailureTypes.SubmissionUnconfirmed,
    }

    constructor(
        private readonly config: AppConfig,
        private readonly logger: Logger,
        private readonly fopClosureApplicationRepository: FopClosureApplicationRepository,
        private readonly fopClosureApplicationDataRepository: FopClosureApplicationDataRepository,
        private readonly fopClosureCancellationService: FopClosureCancellationService,
        private readonly fopClosureClosingService: FopClosureClosingService,
        private readonly fopClosureDataService: FopClosureDataService,
        private readonly fopClosureExtractService: FopClosureExtractService,
        private readonly fopClosureFileService: FopClosureFileService,
        private readonly fopClosureNotificationService: FopClosureNotificationService,
        private readonly fopClosureSubmissionService: FopClosureSubmissionService,
        private readonly fopClosureWorkflowService: FopClosureWorkflowService,
    ) {}

    async cancelExpiredDraft(args: ApplicationIdArgs): Promise<boolean> {
        return await this.fopClosureCancellationService.cancelExpiredDraft(args.applicationId)
    }

    async getSubmittedAt(args: ApplicationIdArgs): Promise<number | null> {
        const application = await this.fopClosureApplicationRepository.findOneByApplicationId(args.applicationId)
        if (application?.status !== FopClosureApplicationStatuses.Sending || !application.submittedAt) {
            return null
        }

        return application.submittedAt.getTime()
    }

    async submitApplication(args: ApplicationIdArgs): Promise<SubmitApplicationResult> {
        const { applicationId } = args
        const { dataId, data, params } = await this.getApplicationSubmissionData(applicationId)

        const isRepeatAttempt = activityInfo().attempt > 1

        const response = await this.fopClosureSubmissionService.submitApplication(params, isRepeatAttempt)
        if (!response.isAccepted) {
            if (!response.isRejected) {
                const { reasonCode, failureReason } = response

                throw ApplicationFailure.nonRetryable(
                    `EDR did not register the application: ${failureReason}`,
                    this.submissionFailureTypes[reasonCode],
                )
            }

            return response
        }

        const { opId, code } = response

        await this.fopClosureDataService.saveCodeSafe({ applicationId, dataId, data, code })

        return { isAccepted: true, opId }
    }

    async acceptApplication(args: AcceptApplicationArgs): Promise<void> {
        const { applicationId, opId } = args

        const application = await this.fopClosureApplicationRepository.markAsAccepted(applicationId, opId)
        if (!application) {
            return
        }

        await this.fopClosureDataService.prolongDataSafe(application)
        await this.fopClosureNotificationService.notifyAboutApplicationAccepted(application.userIdentifier, applicationId)
    }

    async rejectApplication(args: RejectApplicationArgs): Promise<void> {
        const { applicationId, rejectionReason } = args

        const application = await this.fopClosureApplicationRepository.markAsRejected(applicationId, rejectionReason)
        if (!application) {
            return
        }

        await this.fopClosureDataService.prolongDataSafe(application)
        await this.fopClosureNotificationService.notifyAboutApplicationRejected(application.userIdentifier, applicationId, rejectionReason)
    }

    async expireApplication(args: ExpireApplicationArgs): Promise<void> {
        const { applicationId, reasonCode } = args

        const application = await this.fopClosureApplicationRepository.markAsExpired(applicationId, reasonCode)
        if (!application) {
            return
        }

        await this.fopClosureDataService.prolongDataSafe(application)

        if (reasonCode === FopClosureApplicationReasonCodes.SendingUnconfirmed) {
            await this.fopClosureNotificationService.notifyAboutApplicationUnconfirmed(application.userIdentifier, applicationId)
        } else {
            await this.fopClosureNotificationService.notifyAboutApplicationNotSent(application.userIdentifier, applicationId)
        }
    }

    async fetchExtract(args: ApplicationIdArgs): Promise<void> {
        const { applicationId } = args

        const application = await this.fopClosureApplicationRepository.findOneByApplicationId(applicationId)
        if (application?.status !== FopClosureApplicationStatuses.Accepted || application.extractFileId) {
            return
        }

        const { data } = await this.fopClosureDataService.getData(application)
        if (data.code === undefined) {
            this.logger.error('No EDR access code to fetch the extract', { applicationId })

            return
        }

        const fileContent = await this.fopClosureExtractService.getExtract(data.code, this.config.providers.edr.extractTimeoutMs)

        await this.fopClosureExtractService.attachExtract(applicationId, fileContent)
    }

    async closeOutdatedApplications(): Promise<void> {
        const { statusTimeClosedMs, batchDocumentsSize } = this.config.fopClosure.application
        const statusDateBefore = DateTime.utc().minus({ milliseconds: statusTimeClosedMs }).toJSDate()

        const cursor = this.fopClosureApplicationRepository.findOutdatedClosableCursor(statusDateBefore, batchDocumentsSize)

        for await (const { applicationId } of cursor) {
            await this.closeApplication(applicationId)
        }
    }

    async cancelOutdatedDrafts(): Promise<void> {
        const { outdatedDraftAgeMs, batchDocumentsSize } = this.config.fopClosure.application
        const createdBefore = DateTime.utc().minus({ milliseconds: outdatedDraftAgeMs }).toJSDate()

        const cursor = this.fopClosureApplicationRepository.findOutdatedDraftsCursor(createdBefore, batchDocumentsSize)

        for await (const { applicationId } of cursor) {
            await this.fopClosureCancellationService.cancelOutdatedDraft(applicationId)
        }
    }

    async resumeSendingApplications(): Promise<void> {
        const { retryIntervalMs, batchDocumentsSize } = this.config.fopClosure.application
        const statusDateBefore = DateTime.utc().minus({ milliseconds: retryIntervalMs }).toJSDate()

        const cursor = this.fopClosureApplicationRepository.findSendingCursor(statusDateBefore, batchDocumentsSize)

        for await (const { applicationId } of cursor) {
            await this.signalApplicationSignedSafe(applicationId)
        }
    }

    async expireUnconfirmedApplications(): Promise<void> {
        const { unconfirmedSendingAgeMs, batchDocumentsSize } = this.config.fopClosure.application
        const statusDateBefore = DateTime.utc().minus({ milliseconds: unconfirmedSendingAgeMs }).toJSDate()

        const cursor = this.fopClosureApplicationRepository.findSendingCursor(statusDateBefore, batchDocumentsSize)

        for await (const { applicationId } of cursor) {
            await this.expireApplication({ applicationId, reasonCode: FopClosureApplicationReasonCodes.SendingUnconfirmed })
        }
    }

    async cleanupFinishedApplications(): Promise<void> {
        const { closedRetentionYears, batchDocumentsSize } = this.config.fopClosure.application
        const statusDateBefore = DateTime.utc().minus({ years: closedRetentionYears }).toJSDate()

        const cursor = this.fopClosureApplicationRepository.findFinishedCursor(statusDateBefore, batchDocumentsSize)

        for await (const { applicationId } of cursor) {
            await this.fopClosureApplicationRepository.deleteFinished(applicationId)
        }
    }

    private async closeApplication(applicationId: string): Promise<void> {
        const application = await this.fopClosureApplicationRepository.findOneByApplicationId(applicationId)
        if (!application || !this.isClosableStatus(application.status)) {
            return
        }

        await this.fopClosureClosingService.closeApplication(applicationId, application.status)
    }

    private async signalApplicationSignedSafe(applicationId: string): Promise<void> {
        try {
            await this.fopClosureWorkflowService.signalApplicationSigned(applicationId)
        } catch (err) {
            this.logger.error('Failed to resume the application submission', { err, applicationId })
        }
    }

    private async getApplicationSubmissionData(applicationId: string): Promise<ApplicationSubmissionData> {
        const application = await this.fopClosureApplicationRepository.findOneByApplicationId(applicationId)
        if (application?.status !== FopClosureApplicationStatuses.Sending) {
            throw ApplicationFailure.nonRetryable('Application is not sending', ActivityFailureTypes.ApplicationNotSending)
        }

        const { rfId, submittedAt, dataId } = application
        if (rfId === undefined || !submittedAt || !dataId) {
            throw ApplicationFailure.nonRetryable('Application submission params are missing', ActivityFailureTypes.MissingApplicationData)
        }

        const data = await this.findApplicationData(dataId)
        if (!data) {
            throw ApplicationFailure.nonRetryable('Application data is missing', ActivityFailureTypes.MissingApplicationData)
        }

        const signedFiles = this.findSignedFiles(applicationId, data)
        if (!signedFiles) {
            throw ApplicationFailure.nonRetryable('Application signature is missing', ActivityFailureTypes.MissingApplicationData)
        }

        return { dataId, data, params: { rfId, submittedAt, ...signedFiles } }
    }

    private async findApplicationData(dataId: Types.ObjectId): Promise<ApplicationData | undefined> {
        try {
            return await this.fopClosureApplicationDataRepository.get(dataId)
        } catch (err) {
            if (err instanceof NotFoundError) {
                return undefined
            }

            throw err
        }
    }

    private findSignedFiles(applicationId: string, { hashedFiles, signedItems }: ApplicationData): SubmissionSignedFiles | undefined {
        const applicationFileName = this.fopClosureFileService.getApplicationFileName(applicationId)
        const operationDataFileName = this.fopClosureFileService.getOperationDataFileName(applicationId)
        const applicationHashedFile = hashedFiles?.find(({ fileName }) => fileName === applicationFileName)
        const applicationSignedItem = signedItems?.find(({ name }) => name === applicationFileName)
        const operationSignedItem = signedItems?.find(({ name }) => name === operationDataFileName)

        if (!applicationHashedFile || !applicationSignedItem || !operationSignedItem) {
            return undefined
        }

        return { applicationHashedFile, applicationSignedItem, operationSignedItem }
    }

    private isClosableStatus(status: FopClosureApplicationStatus): status is FopClosureApplicationClosableStatus {
        return this.closableStatuses.has(status)
    }
}

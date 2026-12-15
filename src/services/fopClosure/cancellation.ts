import { Logger } from '@diia-inhouse/types'

import {
    FopClosureApplication,
    FopClosureApplicationDraftStatus,
    FopClosureApplicationDraftStatuses,
    FopClosureApplicationStatus,
    FopClosureApplicationStatuses,
} from '#models/fopClosureApplication.types.js'

import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'

import { CancelApplicationResult } from './cancellation.types.js'
import FopClosureDataService from './data.js'
import FopClosureFileService from './file.js'
import { FinalScreenCodes, NextSteps, ProcessCodes } from './fopClosure.types.js'
import FopClosureNotificationService from './notification.js'
import FopClosureWorkflowService from './workflow.js'

export default class FopClosureCancellationService {
    private readonly draftStatuses: ReadonlySet<FopClosureApplicationStatus> = new Set(FopClosureApplicationDraftStatuses)

    constructor(
        private readonly logger: Logger,
        private readonly fopClosureApplicationRepository: FopClosureApplicationRepository,
        private readonly fopClosureDataService: FopClosureDataService,
        private readonly fopClosureFileService: FopClosureFileService,
        private readonly fopClosureNotificationService: FopClosureNotificationService,
        private readonly fopClosureWorkflowService: FopClosureWorkflowService,
    ) {}

    async cancelApplication(userIdentifier: string, applicationId: string, force = false): Promise<CancelApplicationResult> {
        const { status } = await this.fopClosureDataService.getOwnApplication(userIdentifier, applicationId)

        if (!this.isDraftStatus(status)) {
            return { processCode: ProcessCodes.ApplicationStatusChanged }
        }

        if (!force) {
            return { processCode: ProcessCodes.CancelApplicationConfirmation }
        }

        const cancelledApplication = await this.fopClosureApplicationRepository.markAsCancelledByApplicant(
            userIdentifier,
            applicationId,
            status,
        )

        if (!cancelledApplication) {
            return { processCode: ProcessCodes.ApplicationStatusChanged }
        }

        this.logger.info('Draft application cancelled', { applicationId })

        await this.removeCancelledDraftData(cancelledApplication)

        return { nextStep: NextSteps.FinalScreen, code: FinalScreenCodes.FopClosureCancelled }
    }

    async cancelOutdatedDraft(applicationId: string): Promise<void> {
        const cancelledApplication = await this.fopClosureApplicationRepository.markAsCancelledBySystem(applicationId)
        if (!cancelledApplication) {
            return
        }

        await this.removeCancelledDraftData(cancelledApplication)
        await this.fopClosureNotificationService.notifyAboutApplicationCancelled(cancelledApplication.userIdentifier)
    }

    async cancelExpiredDraft(applicationId: string): Promise<boolean> {
        const cancelledApplication = await this.fopClosureApplicationRepository.markAsCancelledBySystem(applicationId)

        if (!cancelledApplication) {
            const application = await this.fopClosureApplicationRepository.findOneByApplicationId(applicationId)

            return application?.status !== FopClosureApplicationStatuses.Sending
        }

        await this.removeDraftData(cancelledApplication)
        await this.fopClosureNotificationService.notifyAboutApplicationCancelled(cancelledApplication.userIdentifier)

        return true
    }

    private async removeCancelledDraftData(cancelledApplication: FopClosureApplication): Promise<void> {
        await this.removeDraftData(cancelledApplication)
        await this.signalCancelledSafe(cancelledApplication.applicationId)
    }

    private async removeDraftData(cancelledApplication: FopClosureApplication): Promise<void> {
        const { applicationFileId, dataId } = cancelledApplication

        if (applicationFileId) {
            await this.fopClosureFileService.deleteFileSafe(applicationFileId)
        }

        if (dataId) {
            await this.fopClosureDataService.removeDataSafe(dataId)
        }
    }

    private isDraftStatus(status: FopClosureApplicationStatus): status is FopClosureApplicationDraftStatus {
        return this.draftStatuses.has(status)
    }

    private async signalCancelledSafe(applicationId: string): Promise<void> {
        try {
            await this.fopClosureWorkflowService.signalApplicationCancelled(applicationId)
        } catch (err) {
            this.logger.error('Failed to signal the workflow about the cancelled draft', { err, applicationId })
        }
    }
}

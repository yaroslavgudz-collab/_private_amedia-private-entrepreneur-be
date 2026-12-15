import {
    ActivityFailure,
    ApplicationFailure,
    buildActivitiesProxy,
    condition,
    defineSignal,
    isNonRetryableFailure,
    log,
    setHandler,
    sleep,
} from '@diia-inhouse/workflow/operations'

import { type ActivityFailureType, ActivityFailureTypes } from '#worker/activities/fopClosure/application.types.js'
import type { workerActivities } from '#worker/activities/index.js'

import { lifecycleActivities } from './activityProxies.js'
import {
    type FopClosureApplicationSubmissionParams,
    type FopClosureApplicationWorkflowParams,
    type FopClosureApplicationWorkflowResult,
    WorkflowExpiredReasonCodes,
    type WorkflowStatus,
    WorkflowStatuses,
} from './fopClosureApplication.types.js'

export const applicationSignedSignal = defineSignal('applicationSigned')

export const applicationCancelledSignal = defineSignal('applicationCancelled')

export class FopClosureApplicationWorkflow {
    private static idPrefix = 'fop-closure'

    static getId(applicationId: string): string {
        return `${this.idPrefix}-${applicationId}`
    }

    async processApplicationWorkflow(params: FopClosureApplicationWorkflowParams): Promise<FopClosureApplicationWorkflowResult> {
        const { applicationId, draftTtlMs, statusTimeExpiredMs, retryIntervalMs } = params

        log.info('Starting FOP closure application workflow', { applicationId })

        let isSigned = false
        let isCancelled = false

        setHandler(applicationSignedSignal, () => {
            log.info('Handling applicationSigned signal', { applicationId })

            isSigned = true
        })

        setHandler(applicationCancelledSignal, () => {
            log.info('Handling applicationCancelled signal', { applicationId })

            isCancelled = true
        })

        const draftResult = await Promise.race([
            condition(() => isSigned).then(() => ({ type: 'signed' as const })),
            condition(() => isCancelled).then(() => ({ type: 'cancelled' as const })),
            sleep(draftTtlMs).then(() => ({ type: 'timeout' as const })),
        ])

        if (draftResult.type === 'cancelled') {
            log.info('Handling draft result: cancelled', { applicationId })

            return { status: null }
        }

        if (draftResult.type === 'timeout') {
            log.info('Handling draft result: TTL passed without the signature', { applicationId })

            const isDraftCancelled = await lifecycleActivities.cancelExpiredDraft({ applicationId })
            if (isDraftCancelled) {
                return { status: null }
            }

            log.info('Draft was signed while the TTL activity was running', { applicationId })
        }

        const status = await this.submitApplication({ applicationId, statusTimeExpiredMs, retryIntervalMs })

        log.info('FOP closure application workflow completed', { applicationId, status })

        return { status }
    }

    private async submitApplication(params: FopClosureApplicationSubmissionParams): Promise<WorkflowStatus | null> {
        const { applicationId, statusTimeExpiredMs, retryIntervalMs } = params

        const submittedAt = await lifecycleActivities.getSubmittedAt({ applicationId })
        const submissionBudgetMs = submittedAt === null ? statusTimeExpiredMs : submittedAt + statusTimeExpiredMs - Date.now()

        if (submissionBudgetMs <= 0) {
            log.error('FOP closure application submission budget ran out before the submission', { applicationId })

            await lifecycleActivities.expireApplication({ applicationId, reasonCode: WorkflowExpiredReasonCodes.SendingUnconfirmed })

            return WorkflowStatuses.Expired
        }

        const { fopClosureApplication } = buildActivitiesProxy<typeof workerActivities>()
        const submissionActivities = fopClosureApplication({
            startToCloseTimeout: '1 minute',
            scheduleToCloseTimeout: submissionBudgetMs,
            retry: {
                initialInterval: retryIntervalMs,
                backoffCoefficient: 1,
                maximumInterval: retryIntervalMs,
            },
        })

        let submissionResult: Awaited<ReturnType<typeof submissionActivities.submitApplication>>

        try {
            submissionResult = await submissionActivities.submitApplication({ applicationId })
        } catch (err) {
            if (this.hasActivityFailureType(err, ActivityFailureTypes.ApplicationNotSending)) {
                log.info('FOP closure application has already left sending, nothing to submit', { applicationId })

                return null
            }

            const isSubmissionImpossible = isNonRetryableFailure(err)
            const isSubmissionBudgetExhausted = err instanceof ActivityFailure && err.retryState === 'TIMEOUT'

            if (!isSubmissionImpossible && !isSubmissionBudgetExhausted) {
                throw err
            }

            log.error('FOP closure application submission failed', { applicationId, err })

            const isSubmissionUnconfirmed =
                isSubmissionBudgetExhausted || this.hasActivityFailureType(err, ActivityFailureTypes.SubmissionUnconfirmed)
            const reasonCode = isSubmissionUnconfirmed
                ? WorkflowExpiredReasonCodes.SendingUnconfirmed
                : WorkflowExpiredReasonCodes.SendingFailed

            await lifecycleActivities.expireApplication({ applicationId, reasonCode })

            return WorkflowStatuses.Expired
        }

        if (!submissionResult.isAccepted) {
            const { rejectionReason } = submissionResult

            await lifecycleActivities.rejectApplication({ applicationId, rejectionReason })

            return WorkflowStatuses.Rejected
        }

        await lifecycleActivities.acceptApplication({ applicationId, opId: submissionResult.opId })
        await this.fetchExtract(applicationId)

        return WorkflowStatuses.Accepted
    }

    private hasActivityFailureType(err: unknown, type: ActivityFailureType): boolean {
        if (!(err instanceof ActivityFailure) || !(err.cause instanceof ApplicationFailure)) {
            return false
        }

        return err.cause.type === type
    }

    private async fetchExtract(applicationId: string): Promise<void> {
        const { fopClosureApplication } = buildActivitiesProxy<typeof workerActivities>()
        const extractActivities = fopClosureApplication({
            startToCloseTimeout: '1 minute',
            retry: {
                maximumAttempts: 1,
            },
        })

        try {
            await extractActivities.fetchExtract({ applicationId })
        } catch (err) {
            log.error('FOP closure extract was not fetched', { applicationId, err })
        }
    }
}

export async function processFopClosureApplicationWorkflow(
    params: FopClosureApplicationWorkflowParams,
): Promise<FopClosureApplicationWorkflowResult> {
    const workflow = new FopClosureApplicationWorkflow()

    return await workflow.processApplicationWorkflow(params)
}

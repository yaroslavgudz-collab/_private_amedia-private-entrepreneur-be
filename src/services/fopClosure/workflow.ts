import { Logger } from '@diia-inhouse/types'
import { TemporalClient } from '@diia-inhouse/workflow/client'
import { WorkflowExecutionAlreadyStartedError } from '@diia-inhouse/workflow/common'

import { AppConfig } from '#configs/config.types.js'
import {
    FopClosureApplicationWorkflow,
    applicationCancelledSignal,
    applicationSignedSignal,
    processFopClosureApplicationWorkflow,
} from '#worker/workflows/fopClosure/fopClosureApplication.js'
import { FopClosureApplicationWorkflowParams } from '#worker/workflows/fopClosure/fopClosureApplication.types.js'

export default class FopClosureWorkflowService {
    constructor(
        private readonly config: AppConfig,
        private readonly logger: Logger,
        private readonly temporalClient: TemporalClient,
    ) {}

    async start(applicationId: string): Promise<void> {
        const workflowId = FopClosureApplicationWorkflow.getId(applicationId)

        await this.temporalClient.workflow.start(processFopClosureApplicationWorkflow, {
            args: [this.buildParams(applicationId)],
            workflowId,
            taskQueue: this.config.temporal.taskQueue,
            workflowIdReusePolicy: 'REJECT_DUPLICATE',
        })

        this.logger.info('Workflow started', { applicationId, workflowId })
    }

    async signalApplicationSigned(applicationId: string): Promise<void> {
        const workflowId = FopClosureApplicationWorkflow.getId(applicationId)

        try {
            await this.temporalClient.workflow.signalWithStart(processFopClosureApplicationWorkflow, {
                args: [this.buildParams(applicationId)],
                workflowId,
                taskQueue: this.config.temporal.taskQueue,
                workflowIdReusePolicy: 'REJECT_DUPLICATE',
                signal: applicationSignedSignal,
                signalArgs: [],
            })
        } catch (err) {
            if (err instanceof WorkflowExecutionAlreadyStartedError) {
                this.logger.error('Workflow has already finished, the signature signal is not delivered', {
                    err,
                    applicationId,
                    workflowId,
                })

                return
            }

            throw err
        }

        this.logger.info('Workflow signalled about the signature', { applicationId, workflowId })
    }

    async signalApplicationCancelled(applicationId: string): Promise<void> {
        const handle = this.temporalClient.workflow.getHandle(FopClosureApplicationWorkflow.getId(applicationId))

        await handle.signal(applicationCancelledSignal)
    }

    private buildParams(applicationId: string): FopClosureApplicationWorkflowParams {
        const { draftTtlMs, statusTimeExpiredMs, retryIntervalMs } = this.config.fopClosure.application

        return { applicationId, draftTtlMs, statusTimeExpiredMs, retryIntervalMs }
    }
}

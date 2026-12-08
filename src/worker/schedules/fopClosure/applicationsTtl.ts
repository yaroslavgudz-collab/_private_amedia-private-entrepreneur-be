import { TemporalConfig } from '@diia-inhouse/workflow'
import { ScheduleOptions } from '@diia-inhouse/workflow/client'

import { startFopClosureApplicationsTtlWorkflow } from '#worker/workflows/fopClosure/applicationsTtl.js'

export const startFopClosureApplicationsTtlScheduleTask = (config: TemporalConfig): ScheduleOptions => ({
    scheduleId: 'fop-closure-applications-ttl-schedule-task',
    spec: {
        timezone: 'Europe/Kyiv',
        intervals: [
            {
                every: '1 hour',
            },
        ],
    },
    policies: {
        overlap: 'SKIP',
        catchupWindow: '1 hour',
    },
    action: {
        type: 'startWorkflow',
        taskQueue: config.taskQueue,
        workflowType: startFopClosureApplicationsTtlWorkflow,
    },
})

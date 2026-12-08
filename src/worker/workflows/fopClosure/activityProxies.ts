import { buildActivitiesProxy } from '@diia-inhouse/workflow/operations'

import type { workerActivities } from '#worker/activities/index.js'

const { fopClosureApplication } = buildActivitiesProxy<typeof workerActivities>()

export const lifecycleActivities = fopClosureApplication({
    startToCloseTimeout: '10 seconds',
    scheduleToCloseTimeout: '24 hours',
    retry: {
        initialInterval: '1 second',
        backoffCoefficient: 2,
        maximumInterval: '1 hour',
    },
})

export const scheduleActivities = fopClosureApplication({
    startToCloseTimeout: '10 minutes',
    retry: {
        maximumAttempts: 1,
    },
})

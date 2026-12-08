import { ServiceRulesConfig, QueueConfigType } from '@diia-inhouse/diia-queue'

import {
    InternalQueueNames,
    InternalTopics,
    ScheduledTaskEvents,
    ScheduledTaskQueueNames,
} from '#configs/queue.types.js'

export default {
    portalEvents: [],
    queuesConfig: {
        [QueueConfigType.Internal]: {
            [InternalQueueNames.QueuePrivateEntrepreneurService]: {
                topics: [],
            },
            [ScheduledTaskQueueNames.ScheduledTasksQueuePrivateEntrepreneurService]: {
                topics: [InternalTopics.TopicScheduledTasks],
            },
        },
    },
    servicesConfig: {
        [QueueConfigType.Internal]: {
            subscribe: [
                ScheduledTaskQueueNames.ScheduledTasksQueuePrivateEntrepreneurService,
                InternalQueueNames.QueuePrivateEntrepreneurService
            ],
            publish: [],
        },
        [QueueConfigType.External]: {
            subscribe: [],
            publish: [],
        },
    },
    topicsConfig: {
        [QueueConfigType.Internal]: {
            [InternalTopics.TopicScheduledTasks]: {
                events: Object.values(ScheduledTaskEvents),
            },
        },
        [QueueConfigType.External]: {},
    },
} satisfies ServiceRulesConfig

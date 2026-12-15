import { ExchangeType, QueueConfigType, ServiceRulesConfig } from '@diia-inhouse/diia-queue'
import { EnvService } from '@diia-inhouse/env'

import {
    ExternalEvents,
    ExternalExchangeNames,
    ExternalTopics,
    InternalEvents,
    InternalQueueNames,
    InternalTopics,
    ScheduledTaskEvents,
    ScheduledTaskQueueNames,
} from '#configs/queue.types.js'

export default {
    portalEvents: [],
    messageBrokerServices: {
        externalEventBus: {
            queuesOptions: [],
            exchangesOptions: [
                {
                    type: ExchangeType.Direct,
                    name: ExternalExchangeNames.TopicExternalTaxCabinet,
                    declare: EnvService.getVar('EXTERNAL_RABBIT_ASSERT_EXCHANGES', 'boolean', false),
                },
            ],
        },
    },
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
                InternalQueueNames.QueuePrivateEntrepreneurService,
            ],
            publish: [],
        },
        [QueueConfigType.External]: {
            subscribe: [],
            publish: [
                ExternalEvents.SearchSubjects,
                ExternalEvents.CheckSubjectAutoStop,
                ExternalEvents.RegisterSubjectAutoStop,
                ExternalEvents.SubjectAutoStopExtract,
            ],
        },
    },
    topicsConfig: {
        [QueueConfigType.Internal]: {
            [InternalTopics.TopicScheduledTasks]: {
                events: Object.values(ScheduledTaskEvents),
            },
            [InternalTopics.TopicSendNotificationPushes]: {
                events: [InternalEvents.NotifyWithPushes],
            },
        },
        [QueueConfigType.External]: {
            [ExternalTopics.TaxCabinet]: {
                events: [
                    ExternalEvents.SearchSubjects,
                    ExternalEvents.CheckSubjectAutoStop,
                    ExternalEvents.RegisterSubjectAutoStop,
                    ExternalEvents.SubjectAutoStopExtract,
                ],
            },
        },
    },
} satisfies ServiceRulesConfig

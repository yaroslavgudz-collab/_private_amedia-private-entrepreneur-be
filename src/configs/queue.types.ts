export const InternalQueueNames = {
    QueuePrivateEntrepreneurService: 'QueuePrivateEntrepreneurService',
} as const

export const ScheduledTaskQueueNames = {
    ScheduledTasksQueuePrivateEntrepreneurService: 'ScheduledTasksQueuePrivateEntrepreneurService',
} as const

export const InternalTopics = {
    TopicScheduledTasks: 'TopicScheduledTasks',
    TopicSendNotificationPushes: 'TopicSendNotificationPushes',
} as const

export const ExternalTopics = {
    TaxCabinet: 'TaxCabinet',
} as const

export const ExternalExchangeNames = {
    TopicExternalTaxCabinet: 'TopicExternalTaxCabinet',
} as const

export const InternalEvents = {
    NotifyWithPushes: 'notify-with-pushes',
} as const

export const ExternalEvents = {
    SearchSubjects: 'private-entrepreneur.search-subjects',
    CheckSubjectAutoStop: 'private-entrepreneur.check-subject-auto-stop',
    RegisterAutoStop: 'private-entrepreneur.register-auto-stop',
    OperationExtract: 'private-entrepreneur.operation-extract',
} as const

export const ScheduledTaskEvents = {} as const

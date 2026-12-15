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
    RegisterSubjectAutoStop: 'private-entrepreneur.register-subject-auto-stop',
    SubjectAutoStopExtract: 'private-entrepreneur.subject-auto-stop-extract',
} as const

export const ScheduledTaskEvents = {} as const

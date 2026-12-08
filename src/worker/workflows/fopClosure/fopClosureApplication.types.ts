export const WorkflowStatuses = {
    Accepted: 'accepted',
    Rejected: 'rejected',
    Expired: 'expired',
} as const

export type WorkflowStatus = (typeof WorkflowStatuses)[keyof typeof WorkflowStatuses]

export const WorkflowExpiredReasonCodes = {
    SendingFailed: 'sending_failed',
    SendingUnconfirmed: 'sending_unconfirmed',
} as const

export interface FopClosureApplicationSubmissionParams {
    applicationId: string
    statusTimeExpiredMs: number
    retryIntervalMs: number
}

export interface FopClosureApplicationWorkflowParams extends FopClosureApplicationSubmissionParams {
    draftTtlMs: number
}

export interface FopClosureApplicationWorkflowResult {
    status: WorkflowStatus | null
}

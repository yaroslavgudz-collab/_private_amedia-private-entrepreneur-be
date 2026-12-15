import { Types } from '@diia-inhouse/db'
import { StatusHistoryItem } from '@diia-inhouse/types'

export const FopClosureApplicationStatuses = {
    Draft: 'draft',
    SignatureAwaiting: 'signatureAwaiting',
    Sending: 'sending',
    Accepted: 'accepted',
    Rejected: 'rejected',
    Expired: 'expired',
    Cancelled: 'cancelled',
    Closed: 'closed',
} as const

export type FopClosureApplicationStatus = (typeof FopClosureApplicationStatuses)[keyof typeof FopClosureApplicationStatuses]

export const FopClosureApplicationDraftStatuses = [
    FopClosureApplicationStatuses.Draft,
    FopClosureApplicationStatuses.SignatureAwaiting,
] as const

export type FopClosureApplicationDraftStatus = (typeof FopClosureApplicationDraftStatuses)[number]

export const FopClosureApplicationUnfinishedStatuses = [
    ...FopClosureApplicationDraftStatuses,
    FopClosureApplicationStatuses.Sending,
] as const

export const FopClosureApplicationCreationBlockingStatuses = [
    ...FopClosureApplicationUnfinishedStatuses,
    FopClosureApplicationStatuses.Accepted,
] as const

export const FopClosureApplicationClosableStatuses = [
    FopClosureApplicationStatuses.Accepted,
    FopClosureApplicationStatuses.Rejected,
    FopClosureApplicationStatuses.Expired,
] as const

export type FopClosureApplicationClosableStatus = (typeof FopClosureApplicationClosableStatuses)[number]

export const FopClosureApplicationNegativeResultStatuses = [
    FopClosureApplicationStatuses.Rejected,
    FopClosureApplicationStatuses.Expired,
] as const

export type FopClosureApplicationNegativeResultStatus = (typeof FopClosureApplicationNegativeResultStatuses)[number]

export const FopClosureApplicationFinishedStatuses = [
    FopClosureApplicationStatuses.Cancelled,
    FopClosureApplicationStatuses.Closed,
] as const

export const FopClosureApplicationHiddenStatuses = FopClosureApplicationFinishedStatuses

export const FopClosureApplicationReasonCodes = {
    SendingFailed: 'sending_failed',
    SendingUnconfirmed: 'sending_unconfirmed',
    CancelledDraft: 'cancelled_draft',
    CancelledSignatureAwaiting: 'cancelled_signatureAwaiting',
    CancelledBySystem: 'cancelled_by_system',
    ClosedAccepted: 'closed_accepted',
    ClosedRejected: 'closed_rejected',
    ClosedExpired: 'closed_expired',
} as const

export type FopClosureApplicationReasonCode = (typeof FopClosureApplicationReasonCodes)[keyof typeof FopClosureApplicationReasonCodes]

export type FopClosureApplicationExpiredReasonCode =
    | typeof FopClosureApplicationReasonCodes.SendingFailed
    | typeof FopClosureApplicationReasonCodes.SendingUnconfirmed

export type FopClosureApplicationCancelledReasonCode =
    | typeof FopClosureApplicationReasonCodes.CancelledDraft
    | typeof FopClosureApplicationReasonCodes.CancelledSignatureAwaiting
    | typeof FopClosureApplicationReasonCodes.CancelledBySystem

export type FopClosureApplicationClosedReasonCode =
    | typeof FopClosureApplicationReasonCodes.ClosedAccepted
    | typeof FopClosureApplicationReasonCodes.ClosedRejected
    | typeof FopClosureApplicationReasonCodes.ClosedExpired

export interface FopClosureApplication {
    applicationId: string
    userIdentifier: string
    status: FopClosureApplicationStatus
    reasonCode?: FopClosureApplicationReasonCode
    statusDate: Date
    statusHistory: StatusHistoryItem<FopClosureApplicationStatus>[]
    submittedAt?: Date
    dataId?: Types.ObjectId
    applicationFileId?: string
    rfId?: number
    rejectionReason?: string
    opId?: number
    extractFileId?: string
    createdAt: Date
    updatedAt: Date
}

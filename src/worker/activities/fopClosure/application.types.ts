import type { Types } from '@diia-inhouse/db'

import type { EdrSubmissionRejected, SubmitApplicationParams } from '#services/fopClosure/submission.types.js'

import type { FopClosureApplicationExpiredReasonCode } from '#models/fopClosureApplication.types.js'
import type { ApplicationData } from '#models/fopClosureApplicationData.types.js'

export interface ApplicationIdArgs {
    applicationId: string
}

export interface AcceptApplicationArgs extends ApplicationIdArgs {
    opId: number
}

export interface RejectApplicationArgs extends ApplicationIdArgs {
    rejectionReason?: string
}

export interface ExpireApplicationArgs extends ApplicationIdArgs {
    reasonCode: FopClosureApplicationExpiredReasonCode
}

export interface SubmitApplicationAccepted {
    isAccepted: true
    opId: number
}

export type SubmitApplicationResult = SubmitApplicationAccepted | EdrSubmissionRejected

export interface ApplicationSubmissionData {
    dataId: Types.ObjectId
    data: ApplicationData
    params: SubmitApplicationParams
}

export type SubmissionSignedFiles = Pick<SubmitApplicationParams, 'applicationHashedFile' | 'applicationSignedItem' | 'operationSignedItem'>

export const ActivityFailureTypes = {
    ApplicationNotSending: 'APPLICATION_NOT_SENDING',
    MissingApplicationData: 'MISSING_APPLICATION_DATA',
    SubmissionFailed: 'SUBMISSION_FAILED',
    SubmissionUnconfirmed: 'SUBMISSION_UNCONFIRMED',
} as const

export type ActivityFailureType = (typeof ActivityFailureTypes)[keyof typeof ActivityFailureTypes]

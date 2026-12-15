import { HashedFile, SignedItem } from '@diia-inhouse/types'

import { FopClosureApplicationExpiredReasonCode } from '#models/fopClosureApplication.types.js'

export interface SubmitApplicationParams {
    rfId: number
    submittedAt: Date
    /** The application PDF: its hash goes to `documents[].hash` */
    applicationHashedFile: HashedFile
    /** The internal signature of the application PDF, «PDF-файл документа з підписом» of `files[].file` */
    applicationSignedItem: SignedItem
    /** The internal signature of the operation data (`sign`) */
    operationSignedItem: SignedItem
}

export interface EdrSubmissionAccepted {
    isAccepted: true
    opId: number
    code?: number
}

export interface EdrSubmissionRejected {
    isAccepted: false
    isRejected: true
    rejectionReason?: string
}

/** ЄДР answered, but did not register the application: `sending_failed` (FOP is not closed) or `sending_unconfirmed` (result unknown), not retried */
export interface EdrSubmissionNotRegistered {
    isAccepted: false
    isRejected: false
    reasonCode: FopClosureApplicationExpiredReasonCode
    failureReason: string
}

export type EdrSubmissionResult = EdrSubmissionAccepted | EdrSubmissionRejected | EdrSubmissionNotRegistered

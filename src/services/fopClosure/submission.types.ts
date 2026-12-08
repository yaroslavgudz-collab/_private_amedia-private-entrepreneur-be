import { HashedFile, SignedItem } from '@diia-inhouse/types'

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
    /** Access code to the ЄДР extract (`operation-extract`) */
    code?: number
}

export interface EdrSubmissionRejected {
    isAccepted: false
    isRequestInvalid: false
    rejectionReason?: string
}

/** ЄДР did not take the request at its technical validation (`errorMessage`): not retried, `sending_failed` at once */
export interface EdrSubmissionRequestInvalid {
    isAccepted: false
    isRequestInvalid: true
    errorMessage: string
}

export type EdrSubmissionResult = EdrSubmissionAccepted | EdrSubmissionRejected | EdrSubmissionRequestInvalid

import { ApplicationStatusChanged } from './fopClosure.types.js'

export interface ApplicationConfirmationData {
    isStatusChanged: false
    fullName: string
    rnokpp: string
    phoneNumber: string
    email: string
}

export type ApplicationConfirmationResult = ApplicationConfirmationData | ApplicationStatusChanged

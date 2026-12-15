import { ProcessCode } from './fopClosure.types.js'

export interface ApplicationConfirmationData {
    isRefused: false
    fullName: string
    rnokpp: string
    phoneNumber: string
    email: string
}

export interface ApplicationConfirmationRefused {
    isRefused: true
    processCode: ProcessCode
}

export type ApplicationConfirmationResult = ApplicationConfirmationData | ApplicationConfirmationRefused

import { ProcessCode } from './fopClosure.types.js'

export interface RegistrationActionAllowed {
    isAllowed: true
    rfId: number
}

export interface RegistrationActionRefused {
    isAllowed: false
    processCode: ProcessCode
}

export type RegistrationActionCheckResult = RegistrationActionAllowed | RegistrationActionRefused

import { ApplicationStatusChanged, NextStep, ProcessCode } from './fopClosure.types.js'

export interface GetApplicationContactsAllowed {
    isStatusChanged: false
    applicationId: string
    phoneNumber?: string
    email?: string
}

export type GetApplicationContactsResult = GetApplicationContactsAllowed | ApplicationStatusChanged

export interface SaveApplicationContactsParams {
    applicationId: string
    phoneNumber: string
    email: string
}

export interface SaveApplicationContactsAllowed {
    nextStep: NextStep
}

export interface SaveApplicationContactsRefused {
    processCode: ProcessCode
}

export type SaveApplicationContactsResult = SaveApplicationContactsAllowed | SaveApplicationContactsRefused

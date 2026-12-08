import { NextStep, ProcessCode } from './fopClosure.types.js'

export interface CreateApplicationAllowed {
    nextStep: NextStep
    applicationId: string
}

export interface CreateApplicationRefused {
    processCode: ProcessCode
}

export type CreateApplicationResult = CreateApplicationAllowed | CreateApplicationRefused

import { FinalScreenCode, NextStep, ProcessCode } from './fopClosure.types.js'

export interface CancelApplicationCompleted {
    nextStep: NextStep
    code: FinalScreenCode
}

export interface CancelApplicationRefused {
    processCode: ProcessCode
}

export type CancelApplicationResult = CancelApplicationCompleted | CancelApplicationRefused

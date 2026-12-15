import { FopClosureApplication } from '#models/fopClosureApplication.types.js'

import { ProcessCode } from './fopClosure.types.js'
import { ServiceRestriction } from './restriction.types.js'

export interface GetServiceInfoParams {
    nfc?: boolean
    applicationId?: string
    newApplication?: boolean
}

export interface ServiceInfoProcessCode {
    processCode: ProcessCode
}

export interface ServiceInfoRestriction {
    restriction: ServiceRestriction
}

export interface ApplicantDetails {
    fullName: string
    rnokpp: string
}

export interface FopClosureApplicationDetails extends FopClosureApplication, ApplicantDetails {
    applicationFileUrl?: string
    extractFileUrl?: string
    draftTtlHours: number
    extractStorageDays: number
}

export interface ServiceInfoApplication {
    application: FopClosureApplicationDetails | null
}

export type FopClosureServiceInfo = ServiceInfoProcessCode | ServiceInfoRestriction | ServiceInfoApplication

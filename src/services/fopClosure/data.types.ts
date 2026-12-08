import { Types } from '@diia-inhouse/db'

import { FopClosureApplication, FopClosureApplicationDraftStatus } from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

export interface FopClosureApplicationDataWithId {
    dataId: Types.ObjectId
    data: ApplicationData
}

export interface FopClosureSaveCodeParams extends FopClosureApplicationDataWithId {
    applicationId: string
    code?: number
}

export interface FopClosureGetDraftWithDataParams {
    userIdentifier: string
    applicationId: string
    expectedStatuses: readonly FopClosureApplicationDraftStatus[]
}

export interface FopClosureDraftWithData extends FopClosureApplicationDataWithId {
    isStatusChanged: false
    application: FopClosureApplication & { status: FopClosureApplicationDraftStatus }
}

export interface FopClosureDraftStatusChanged {
    isStatusChanged: true
}

export type FopClosureDraftWithDataResult = FopClosureDraftWithData | FopClosureDraftStatusChanged

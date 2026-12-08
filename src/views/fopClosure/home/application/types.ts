import { ChipStatusAtmType } from '@diia-inhouse/design-system'

import { FopClosureApplicationDetails } from '#services/fopClosure/serviceInfo.types.js'

import { FopClosureApplicationHiddenStatuses, FopClosureApplicationStatus } from '#models/fopClosureApplication.types.js'

import { LocaleKey } from '#views/types.js'

export interface ViewParams {
    data: FopClosureApplicationDetails
}

export type VisibleStatus = Exclude<FopClosureApplicationStatus, (typeof FopClosureApplicationHiddenStatuses)[number]>

export interface StatusChip {
    localeKey: LocaleKey
    type: ChipStatusAtmType
}

import { EdrRegistryRestrictions, ServiceRestriction, TaxpayerCardRegistryRestrictions } from '#services/fopClosure/restriction.types.js'

export type ProcessCodeRestriction =
    | typeof TaxpayerCardRegistryRestrictions.MissingTaxpayerCard
    | typeof EdrRegistryRestrictions.EdrRegistryUnavailable
    | typeof EdrRegistryRestrictions.EdrSubjectNotFound

export type StubInfoMessageMlcRestriction = Exclude<ServiceRestriction, ProcessCodeRestriction>

export interface ViewParams {
    restriction: ServiceRestriction
}

import {
    EdrRegistryRestrictions,
    IdentityDocumentRestrictions,
    ServiceRestriction,
    TaxpayerCardRegistryRestrictions,
} from '#services/fopClosure/restriction.types.js'

export type ProcessCodeRestriction =
    | typeof TaxpayerCardRegistryRestrictions.MissingTaxpayerCard
    | typeof IdentityDocumentRestrictions.DemographicRegistryUnavailable
    | typeof EdrRegistryRestrictions.EdrRegistryUnavailable
    | typeof EdrRegistryRestrictions.EdrSubjectNotFound

export type StubInfoMessageMlcRestriction = Exclude<ServiceRestriction, ProcessCodeRestriction>

export interface ViewParams {
    restriction: ServiceRestriction
}

import { ProcessCode, ProcessCodes } from './fopClosure.types.js'

export const TaxpayerCardRegistryRestrictions = {
    MissingTaxpayerCard: 'missingTaxpayerCard',
} as const

export type TaxpayerCardRegistryRestriction = (typeof TaxpayerCardRegistryRestrictions)[keyof typeof TaxpayerCardRegistryRestrictions]

export const IdentityDocumentRestrictions = {
    MissingIdentityDocuments: 'missingIdentityDocuments',
    DemographicRegistryUnavailable: 'demographicRegistryUnavailable',
} as const

export type IdentityDocumentRestriction = (typeof IdentityDocumentRestrictions)[keyof typeof IdentityDocumentRestrictions]

export const DiiaSignatureRestrictions = {
    MissingNfc: 'missingNfc',
} as const

export const EdrRegistryRestrictions = {
    EdrRegistryUnavailable: 'edrRegistryUnavailable',
    EdrSubjectNotFound: 'edrSubjectNotFound',
    FopAlreadyClosed: 'fopAlreadyClosed',
} as const

export type EdrRegistryRestriction = (typeof EdrRegistryRestrictions)[keyof typeof EdrRegistryRestrictions]

export const ServiceRestrictions = {
    ...TaxpayerCardRegistryRestrictions,
    ...IdentityDocumentRestrictions,
    ...DiiaSignatureRestrictions,
    ...EdrRegistryRestrictions,
} as const

export type ServiceRestriction = (typeof ServiceRestrictions)[keyof typeof ServiceRestrictions]

export type ApplicantRestriction = TaxpayerCardRegistryRestriction | IdentityDocumentRestriction

export const ApplicantRestrictionProcessCodes: Record<ApplicantRestriction, ProcessCode> = {
    [ServiceRestrictions.MissingTaxpayerCard]: ProcessCodes.RnokppNotVerified,
    [ServiceRestrictions.MissingIdentityDocuments]: ProcessCodes.MissingIdentityDocuments,
    [ServiceRestrictions.DemographicRegistryUnavailable]: ProcessCodes.DemographicRegistryUnavailable,
}

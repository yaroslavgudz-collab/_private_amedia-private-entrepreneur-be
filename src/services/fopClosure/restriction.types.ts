export const TaxpayerCardRegistryRestrictions = {
    MissingTaxpayerCard: 'missingTaxpayerCard',
} as const

export type TaxpayerCardRegistryRestriction = (typeof TaxpayerCardRegistryRestrictions)[keyof typeof TaxpayerCardRegistryRestrictions]

export const EdrRegistryRestrictions = {
    EdrRegistryUnavailable: 'edrRegistryUnavailable',
    EdrSubjectNotFound: 'edrSubjectNotFound',
    FopAlreadyClosed: 'fopAlreadyClosed',
} as const

export type EdrRegistryRestriction = (typeof EdrRegistryRestrictions)[keyof typeof EdrRegistryRestrictions]

export const IdentityDocumentRestrictions = {
    MissingIdentityDocuments: 'missingIdentityDocuments',
} as const

export type IdentityDocumentRestriction = (typeof IdentityDocumentRestrictions)[keyof typeof IdentityDocumentRestrictions]

export const DiiaSignatureRestrictions = {
    MissingNfc: 'missingNfc',
} as const

export type DiiaSignatureRestriction = (typeof DiiaSignatureRestrictions)[keyof typeof DiiaSignatureRestrictions]

export const ServiceRestrictions = {
    ...TaxpayerCardRegistryRestrictions,
    ...EdrRegistryRestrictions,
    ...IdentityDocumentRestrictions,
    ...DiiaSignatureRestrictions,
} as const

export type ServiceRestriction = (typeof ServiceRestrictions)[keyof typeof ServiceRestrictions]

export type SigningRestriction = TaxpayerCardRegistryRestriction | IdentityDocumentRestriction | DiiaSignatureRestriction

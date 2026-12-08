export const DocumentTypes = {
    TaxpayerCard: 'taxpayer-card',
} as const

export type DocumentType = (typeof DocumentTypes)[keyof typeof DocumentTypes]

export const IdentityDocumentTypes = {
    InternalPassport: 'internal-passport',
    ForeignPassport: 'foreign-passport',
    ResidencePermitPermanent: 'residence-permit-permanent',
    ResidencePermitTemporary: 'residence-permit-temporary',
} as const

export const identityDocumentTypes = Object.values(IdentityDocumentTypes)

export type IdentityDocumentType = (typeof IdentityDocumentTypes)[keyof typeof IdentityDocumentTypes]

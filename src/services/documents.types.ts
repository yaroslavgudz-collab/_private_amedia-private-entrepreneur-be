import { ForeignPassport, GetDocumentsToProcessResponse, InternalPassport, ResidencePermit } from '@diia-inhouse/documents-service-client'

export const IdentityDocumentTypes = {
    InternalPassport: 'internal-passport',
    ForeignPassport: 'foreign-passport',
    ResidencePermitPermanent: 'residence-permit-permanent',
    ResidencePermitTemporary: 'residence-permit-temporary',
} as const

export type IdentityDocumentType = (typeof IdentityDocumentTypes)[keyof typeof IdentityDocumentTypes]

export const identityDocumentTypes = Object.values(IdentityDocumentTypes)

type IdentityDocumentsToProcessResponse = Pick<
    GetDocumentsToProcessResponse,
    'internalPassport' | 'foreignPassport' | 'residencePermitPermanent' | 'residencePermitTemporary'
>

export const IdentityDocumentTypeToDocumentsToProcessKey: Record<IdentityDocumentType, keyof IdentityDocumentsToProcessResponse> = {
    [IdentityDocumentTypes.InternalPassport]: 'internalPassport',
    [IdentityDocumentTypes.ForeignPassport]: 'foreignPassport',
    [IdentityDocumentTypes.ResidencePermitPermanent]: 'residencePermitPermanent',
    [IdentityDocumentTypes.ResidencePermitTemporary]: 'residencePermitTemporary',
}

export type IdentityDocument = InternalPassport | ForeignPassport | ResidencePermit

export interface IdentityDocumentsToProcess {
    documentType: IdentityDocumentType
    status: number
    data: IdentityDocument[]
}

import { ForeignPassport, GetDocumentsToProcessResponse, InternalPassport, ResidencePermit } from '@diia-inhouse/documents-service-client'
import { HttpStatusCode } from '@diia-inhouse/types'

interface IdentityDocumentsOverrides {
    internalPassport?: Partial<InternalPassport>[]
    foreignPassport?: Partial<ForeignPassport>[]
    residencePermitPermanent?: Partial<ResidencePermit>[]
    residencePermitTemporary?: Partial<ResidencePermit>[]
}

export function getDocumentsToProcessResponse(
    overrides: IdentityDocumentsOverrides = {},
    status: number = HttpStatusCode.OK,
): GetDocumentsToProcessResponse {
    const { internalPassport, foreignPassport, residencePermitPermanent, residencePermitTemporary } = overrides

    return {
        ...(internalPassport && { internalPassport: { data: internalPassport as InternalPassport[], status } }),
        ...(foreignPassport && { foreignPassport: { data: foreignPassport as ForeignPassport[], status } }),
        ...(residencePermitPermanent && {
            residencePermitPermanent: { data: residencePermitPermanent as ResidencePermit[], status },
        }),
        ...(residencePermitTemporary && {
            residencePermitTemporary: { data: residencePermitTemporary as ResidencePermit[], status },
        }),
    }
}

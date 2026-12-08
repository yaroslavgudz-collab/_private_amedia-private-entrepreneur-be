import {
    HashFilesToSignReqV3,
    HashFilesToSignRes,
    SignAlgo,
    SigningHistoryRecipient,
    ValidateHashSignaturesRequest as ValidateHashSignaturesReq,
    ValidateHashSignaturesResponse,
} from '@diia-inhouse/diia-signature-service-client'

export interface DefaultRequestProperties {
    documents: string[]
    signAlgo: SignAlgo
    publicService: string
    recipient: SigningHistoryRecipient
}

export type HashFilesToSignRequestV3 = Omit<HashFilesToSignReqV3, keyof DefaultRequestProperties>

export type HashFilesToSignResponse = HashFilesToSignRes

export type ValidateHashSignaturesRequest = Omit<ValidateHashSignaturesReq, keyof DefaultRequestProperties>

export type ValidateHashSignaturesResult = ValidateHashSignaturesResponse

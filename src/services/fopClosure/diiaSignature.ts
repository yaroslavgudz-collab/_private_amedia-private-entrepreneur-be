import { SignAlgo } from '@diia-inhouse/diia-signature-service-client'

import DiiaSignatureService from '#services/diiaSignature.js'

import { AppConfig } from '#configs/config.types.js'

import {
    DefaultRequestProperties,
    HashFilesToSignRequestV3,
    HashFilesToSignResponse,
    ValidateHashSignaturesRequest,
    ValidateHashSignaturesResult,
} from './diiaSignature.types.js'

export default class FopClosureDiiaSignatureService {
    readonly signAlgo: SignAlgo = SignAlgo.DSTU4145_DSTU7564

    constructor(
        private readonly config: AppConfig,
        private readonly diiaSignatureService: DiiaSignatureService,
    ) {}

    async hashFilesToSignV3(request: HashFilesToSignRequestV3): Promise<HashFilesToSignResponse> {
        return await this.diiaSignatureService.hashFilesToSignV3({ ...this.getDefaultRequestProperties(), ...request })
    }

    async validateHashSignatures(request: ValidateHashSignaturesRequest): Promise<ValidateHashSignaturesResult> {
        return await this.diiaSignatureService.validateHashSignatures({ ...this.getDefaultRequestProperties(), ...request })
    }

    private getDefaultRequestProperties(): DefaultRequestProperties {
        const {
            publicServiceCode,
            signature: { documents, recipient },
        } = this.config.fopClosure

        return {
            signAlgo: this.signAlgo,
            documents,
            recipient,
            publicService: publicServiceCode,
        }
    }
}

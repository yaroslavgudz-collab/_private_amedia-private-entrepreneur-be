import {
    DiiaSignaturePrivateClient,
    HashFilesToSignReqV3,
    HashFilesToSignRes,
    ValidateHashSignaturesRequest,
    ValidateHashSignaturesResponse,
} from '@diia-inhouse/diia-signature-service-client'
import { HttpStatusCode, Logger } from '@diia-inhouse/types'
import { type Utils } from '@diia-inhouse/utils'

export default class DiiaSignatureService {
    constructor(
        private readonly utils: Utils,
        private readonly logger: Logger,
        private readonly diiaSignaturePrivateClient: DiiaSignaturePrivateClient,
    ) {}

    async hasActiveDiiaId(userIdentifier: string, mobileUid: string): Promise<boolean> {
        try {
            const { hasDiiaIdIdentifierResult } = await this.diiaSignaturePrivateClient.hasDiiaIdIdentifierV2({
                userIdentifier,
                mobileUid,
            })

            return hasDiiaIdIdentifierResult
        } catch (err) {
            return this.utils.application.handleError(err, (apiError) => {
                const forbiddenHttpStatusCode: number = HttpStatusCode.FORBIDDEN
                if (apiError.getCode() === forbiddenHttpStatusCode) {
                    this.logger.info('Diia signature service denied the diia id check, treating as missing diia id', { userIdentifier })

                    return false
                }

                this.logger.error('Failed to check diia id', { err, userIdentifier })

                throw err
            })
        }
    }

    async hashFilesToSignV3(request: HashFilesToSignReqV3): Promise<HashFilesToSignRes> {
        return await this.diiaSignaturePrivateClient.hashFilesToSignV3(request)
    }

    async validateHashSignatures(request: ValidateHashSignaturesRequest): Promise<ValidateHashSignaturesResponse> {
        return await this.diiaSignaturePrivateClient.validateHashSignaturesV1(request)
    }
}

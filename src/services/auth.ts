import { AuthServiceClient, CompleteUserAuthStepsV2Request, VerifyUserAuthStepSuccessfulV2Request } from '@diia-inhouse/auth-service-client'
import { Logger } from '@diia-inhouse/types'

import { AuthMethod, AuthSchemaCode } from '#services/auth.types.js'

import { AppConfig } from '#configs/config.types.js'

export default class AuthService {
    constructor(
        private readonly logger: Logger,
        private readonly authServicePrivateClient: AuthServiceClient,
        private readonly config: AppConfig,
    ) {}

    async verifyUserAuthStepSuccessfulV2(params: VerifyUserAuthStepSuccessfulV2Request): Promise<void> {
        if (this.config.fopClosure.signature.skipSignatureVerification) {
            return
        }

        await this.authServicePrivateClient.verifyUserAuthStepSuccessfulV2(params)
    }

    async completeUserAuthStepsV2(request: CompleteUserAuthStepsV2Request): Promise<void> {
        if (this.config.fopClosure.signature.skipSignatureVerification) {
            return
        }

        await this.authServicePrivateClient.completeUserAuthStepsV2(request)
    }

    async hasAuthSchemaActiveMethod(code: AuthSchemaCode, method: AuthMethod): Promise<boolean> {
        try {
            const { active } = await this.authServicePrivateClient.hasAuthSchemaActiveMethod({ code, method })

            return active
        } catch (err) {
            this.logger.error('Failed to check auth schema active method', { err })

            throw err
        }
    }
}

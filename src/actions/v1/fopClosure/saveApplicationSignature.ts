import { GrpcAppAction } from '@diia-inhouse/diia-app'

import { SessionType } from '@diia-inhouse/types'
import { ValidationSchema } from '@diia-inhouse/validators'

import { ActionResult, Context } from '#actions/v1/fopClosure/saveApplicationSignature.types.js'

import FopClosureDataService from '#services/fopClosure/data.js'
import FopClosureSignatureService from '#services/fopClosure/signature.js'

export default class SaveApplicationSignatureAction implements GrpcAppAction<Context> {
    readonly name = 'saveFopClosureApplicationSignature'

    readonly sessionType = SessionType.User

    readonly validationRules: ValidationSchema<Context['params']> = {
        applicationId: { type: 'string', empty: false },
        signedItems: {
            type: 'array',
            empty: false,
            items: {
                type: 'object',
                props: {
                    name: { type: 'string', empty: false },
                    signature: { type: 'string', empty: false },
                },
            },
        },
    }

    constructor(
        private readonly fopClosureDataService: FopClosureDataService,
        private readonly fopClosureSignatureService: FopClosureSignatureService,
    ) {}

    async handler(args: Context): Promise<ActionResult> {
        const {
            headers,
            session: {
                user: { identifier: userIdentifier },
            },
            params: { signedItems, applicationId },
        } = args

        return await this.fopClosureDataService.withApplicationLock(
            applicationId,
            async () =>
                await this.fopClosureSignatureService.saveApplicationSignature({
                    userIdentifier,
                    applicationId,
                    signedItems,
                    headers,
                }),
        )
    }
}

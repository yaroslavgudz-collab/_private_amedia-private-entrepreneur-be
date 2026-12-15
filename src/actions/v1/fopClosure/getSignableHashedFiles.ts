import { GrpcAppAction } from '@diia-inhouse/diia-app'

import { SessionType } from '@diia-inhouse/types'
import { ValidationSchema } from '@diia-inhouse/validators'

import { ActionResult, Context } from '#actions/v1/fopClosure/getSignableHashedFiles.types.js'

import FopClosureDataService from '#services/fopClosure/data.js'
import FopClosureSignatureService from '#services/fopClosure/signature.js'

export default class GetSignableHashedFilesAction implements GrpcAppAction<Context> {
    readonly name = 'getFopClosureSignableHashedFiles'

    readonly sessionType = SessionType.User

    readonly validationRules: ValidationSchema<Context['params']> = {
        processId: { type: 'string', empty: false },
        applicationId: { type: 'string', empty: false },
    }

    constructor(
        private readonly fopClosureDataService: FopClosureDataService,
        private readonly fopClosureSignatureService: FopClosureSignatureService,
    ) {}

    async handler(args: Context): Promise<ActionResult> {
        const {
            headers,
            session: { user },
            params: { processId, applicationId },
        } = args

        return await this.fopClosureDataService.withApplicationLock(
            applicationId,
            async () =>
                await this.fopClosureSignatureService.getSignableHashedFiles({
                    userIdentifier: user.identifier,
                    applicationId,
                    processId,
                    headers,
                }),
        )
    }
}

import { GrpcAppAction } from '@diia-inhouse/diia-app'

import { SessionType } from '@diia-inhouse/types'
import { ValidationSchema } from '@diia-inhouse/validators'

import { ActionResult, Context } from '#actions/v1/fopClosure/cancelApplication.types.js'

import FopClosureCancellationService from '#services/fopClosure/cancellation.js'
import FopClosureDataService from '#services/fopClosure/data.js'

import { FopClosureCancellationView } from '#views/fopClosure/cancellation/view.js'

export default class CancelApplicationAction implements GrpcAppAction<Context> {
    readonly name = 'cancelFopClosureApplication'

    readonly sessionType = SessionType.User

    readonly validationRules: ValidationSchema<Context['params']> = {
        applicationId: { type: 'string', empty: false },
        force: { type: 'boolean', optional: true, convert: true },
    }

    constructor(
        private readonly fopClosureCancellationService: FopClosureCancellationService,
        private readonly fopClosureDataService: FopClosureDataService,
        private readonly fopClosureCancellationView: FopClosureCancellationView,
    ) {}

    async handler(args: Context): Promise<ActionResult> {
        const {
            params: { applicationId, force },
            session: { user },
        } = args

        const processCode = await this.fopClosureDataService.withApplicationLock(
            applicationId,
            async () => await this.fopClosureCancellationService.cancelApplication(user.identifier, applicationId, force),
        )

        return this.fopClosureCancellationView.toScreen(processCode)
    }
}

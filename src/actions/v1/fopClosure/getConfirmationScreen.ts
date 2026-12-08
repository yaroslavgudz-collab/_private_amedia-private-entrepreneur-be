import { GrpcAppAction } from '@diia-inhouse/diia-app'

import { SessionType } from '@diia-inhouse/types'
import { ValidationSchema } from '@diia-inhouse/validators'

import { ActionResult, Context } from '#actions/v1/fopClosure/getConfirmationScreen.types.js'

import FopClosureConfirmationService from '#services/fopClosure/confirmation.js'

import { FopClosureConfirmationView } from '#views/fopClosure/confirmation/view.js'

export default class GetConfirmationScreenAction implements GrpcAppAction<Context> {
    readonly name = 'getFopClosureConfirmationScreen'

    readonly sessionType = SessionType.User

    readonly validationRules: ValidationSchema<Context['params']> = {
        applicationId: { type: 'string', empty: false },
    }

    constructor(
        private readonly fopClosureConfirmationService: FopClosureConfirmationService,
        private readonly fopClosureConfirmationView: FopClosureConfirmationView,
    ) {}

    async handler(args: Context): Promise<ActionResult> {
        const {
            params: { applicationId },
            session: { user },
        } = args

        const result = await this.fopClosureConfirmationService.getConfirmationData(user.identifier, applicationId)

        return this.fopClosureConfirmationView.toScreen(result)
    }
}

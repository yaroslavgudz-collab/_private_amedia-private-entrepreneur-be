import { GrpcAppAction } from '@diia-inhouse/diia-app'

import { SessionType } from '@diia-inhouse/types'
import { ValidationSchema } from '@diia-inhouse/validators'

import { ActionResult, Context } from '#actions/v1/fopClosure/getFinalScreen.types.js'

import { FinalScreenCodes } from '#services/fopClosure/fopClosure.types.js'

import { FopClosureFinalScreenView } from '#views/fopClosure/finalScreen/view.js'

export default class GetFinalScreenAction implements GrpcAppAction<Context> {
    readonly name = 'getFopClosureFinalScreen'

    readonly sessionType = SessionType.User

    readonly validationRules: ValidationSchema<Context['params']> = {
        applicationId: { type: 'string', empty: false },
        code: { type: 'string', empty: false, enum: Object.values(FinalScreenCodes) },
    }

    constructor(private readonly fopClosureFinalScreenView: FopClosureFinalScreenView) {}

    async handler(): Promise<ActionResult> {
        return this.fopClosureFinalScreenView.toScreen()
    }
}

import { GrpcAppAction } from '@diia-inhouse/diia-app'

import { SessionType } from '@diia-inhouse/types'
import { ValidationSchema } from '@diia-inhouse/validators'

import { ActionResult, Context } from '#actions/v1/fopClosure/getServiceInfo.types.js'

import FopClosureServiceInfoService from '#services/fopClosure/serviceInfo.js'

import { FopClosureHomeView } from '#views/fopClosure/home/view.js'

export default class GetServiceInfoAction implements GrpcAppAction<Context> {
    readonly name = 'getFopClosureServiceInfo'

    readonly sessionType = SessionType.User

    readonly validationRules: ValidationSchema<Context['params']> = {
        nfc: { type: 'boolean', optional: true, convert: true },
        id: { type: 'string', optional: true, empty: false },
        newApplication: { type: 'boolean', optional: true, convert: true },
    }

    constructor(
        private readonly fopClosureServiceInfoService: FopClosureServiceInfoService,
        private readonly fopClosureHomeView: FopClosureHomeView,
    ) {}

    async handler(args: Context): Promise<ActionResult> {
        const {
            params: { nfc, id: applicationId, newApplication },
            session: { user },
        } = args

        const result = await this.fopClosureServiceInfoService.getServiceInfo(user, { nfc, applicationId, newApplication })

        return this.fopClosureHomeView.toScreen(result)
    }
}

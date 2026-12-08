import { GrpcAppAction } from '@diia-inhouse/diia-app'

import { SessionType } from '@diia-inhouse/types'
import { ValidationSchema } from '@diia-inhouse/validators'

import { ActionResult, Context } from '#actions/v1/fopClosure/getApplicationContacts.types.js'

import FopClosureContactsService from '#services/fopClosure/contacts.js'

import { FopClosureContactsView } from '#views/fopClosure/contacts/view.js'

export default class GetApplicationContactsAction implements GrpcAppAction<Context> {
    readonly name = 'getFopClosureApplicationContacts'

    readonly sessionType = SessionType.User

    readonly validationRules: ValidationSchema<Context['params']> = {
        applicationId: { type: 'string', empty: false },
    }

    constructor(
        private readonly fopClosureContactsService: FopClosureContactsService,
        private readonly fopClosureContactsView: FopClosureContactsView,
    ) {}

    async handler(args: Context): Promise<ActionResult> {
        const {
            params: { applicationId },
            session: { user },
        } = args

        const contacts = await this.fopClosureContactsService.getContacts(user.identifier, applicationId)

        return this.fopClosureContactsView.toScreen(contacts)
    }
}

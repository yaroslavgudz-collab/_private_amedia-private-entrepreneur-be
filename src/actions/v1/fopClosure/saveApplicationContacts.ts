import { GrpcAppAction } from '@diia-inhouse/diia-app'

import { SessionType } from '@diia-inhouse/types'
import { ValidationSchema } from '@diia-inhouse/validators'

import { ActionResult, Context } from '#actions/v1/fopClosure/saveApplicationContacts.types.js'

import FopClosureContactsService from '#services/fopClosure/contacts.js'
import FopClosureDataService from '#services/fopClosure/data.js'

export default class SaveApplicationContactsAction implements GrpcAppAction<Context> {
    readonly name = 'saveFopClosureApplicationContacts'

    readonly sessionType = SessionType.User

    readonly validationRules: ValidationSchema<Context['params']> = {
        applicationId: { type: 'string', empty: false },
        phoneNumber: { type: 'phoneNumber' },
        email: { type: 'email' },
    }

    constructor(
        private readonly fopClosureContactsService: FopClosureContactsService,
        private readonly fopClosureDataService: FopClosureDataService,
    ) {}

    async handler(args: Context): Promise<ActionResult> {
        const {
            params,
            session: { user },
        } = args

        return await this.fopClosureDataService.withApplicationLock(
            params.applicationId,
            async () => await this.fopClosureContactsService.saveContacts(user.identifier, params),
        )
    }
}

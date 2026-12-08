import { GrpcAppAction } from '@diia-inhouse/diia-app'

import { SessionType } from '@diia-inhouse/types'

import { ActionResult, Context } from '#actions/v1/fopClosure/createApplication.types.js'

import FopClosureCreationService from '#services/fopClosure/creation.js'

export default class CreateApplicationAction implements GrpcAppAction<Context> {
    readonly name = 'createFopClosureApplication'

    readonly sessionType = SessionType.User

    constructor(private readonly fopClosureCreationService: FopClosureCreationService) {}

    getLockResource(args: Context): string {
        const {
            session: { user },
        } = args

        return user.identifier
    }

    async handler(args: Context): Promise<ActionResult> {
        const {
            session: { user },
        } = args

        return await this.fopClosureCreationService.createApplication(user)
    }
}

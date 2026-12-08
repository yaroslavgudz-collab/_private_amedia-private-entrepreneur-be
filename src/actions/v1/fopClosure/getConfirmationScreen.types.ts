import { ActionContext, UserSession } from '@diia-inhouse/types'

import { DesignSystemResponse, GetFopClosureConfirmationScreenRequest } from '#generated/index.js'

export type Context = ActionContext<GetFopClosureConfirmationScreenRequest, UserSession>

export type ActionResult = DesignSystemResponse

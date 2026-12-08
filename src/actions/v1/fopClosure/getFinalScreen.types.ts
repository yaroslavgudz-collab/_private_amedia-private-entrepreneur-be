import { ActionContext, UserSession } from '@diia-inhouse/types'

import { DesignSystemResponse, GetFopClosureFinalScreenRequest } from '#generated/index.js'

export type Context = ActionContext<GetFopClosureFinalScreenRequest, UserSession>

export type ActionResult = DesignSystemResponse

import { ActionContext, UserSession } from '@diia-inhouse/types'

import { DesignSystemResponse, GetFopClosureFinalScreenReq } from '#generated/index.js'

export type Context = ActionContext<GetFopClosureFinalScreenReq, UserSession>

export type ActionResult = DesignSystemResponse

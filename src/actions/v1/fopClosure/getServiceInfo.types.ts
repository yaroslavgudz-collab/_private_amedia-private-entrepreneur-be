import { ActionContext, UserSession } from '@diia-inhouse/types'

import { DesignSystemResponse, GetFopClosureServiceInfoReq } from '#generated/index.js'

export type Context = ActionContext<GetFopClosureServiceInfoReq, UserSession>

export type ActionResult = DesignSystemResponse

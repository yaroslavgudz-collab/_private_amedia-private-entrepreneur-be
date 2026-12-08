import { ActionContext, UserSession } from '@diia-inhouse/types'

import { DesignSystemResponse, GetFopClosureServiceInfoRequest } from '#generated/index.js'

export type Context = ActionContext<GetFopClosureServiceInfoRequest, UserSession>

export type ActionResult = DesignSystemResponse

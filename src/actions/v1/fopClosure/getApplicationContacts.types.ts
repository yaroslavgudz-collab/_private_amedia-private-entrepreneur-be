import { ActionContext, UserSession } from '@diia-inhouse/types'

import { DesignSystemResponse, GetFopClosureApplicationContactsReq } from '#generated/index.js'

export type Context = ActionContext<GetFopClosureApplicationContactsReq, UserSession>

export type ActionResult = DesignSystemResponse

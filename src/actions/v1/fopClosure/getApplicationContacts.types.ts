import { ActionContext, UserSession } from '@diia-inhouse/types'

import { DesignSystemResponse, GetFopClosureApplicationContactsRequest } from '#generated/index.js'

export type Context = ActionContext<GetFopClosureApplicationContactsRequest, UserSession>

export type ActionResult = DesignSystemResponse

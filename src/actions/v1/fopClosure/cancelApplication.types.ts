import { ActionContext, UserSession } from '@diia-inhouse/types'

import { CancelFopClosureApplicationReq, DesignSystemResponse } from '#generated/index.js'

export type Context = ActionContext<CancelFopClosureApplicationReq, UserSession>

export type ActionResult = DesignSystemResponse

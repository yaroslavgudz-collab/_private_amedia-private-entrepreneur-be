import { ActionContext, UserSession } from '@diia-inhouse/types'

import { CancelFopClosureApplicationRequest, DesignSystemResponse } from '#generated/index.js'

export type Context = ActionContext<CancelFopClosureApplicationRequest, UserSession>

export type ActionResult = DesignSystemResponse

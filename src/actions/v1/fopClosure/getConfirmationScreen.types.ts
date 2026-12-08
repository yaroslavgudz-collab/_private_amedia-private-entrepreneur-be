import { ActionContext, UserSession } from '@diia-inhouse/types'

import { DesignSystemResponse, GetFopClosureConfirmationScreenReq } from '#generated/index.js'

export type Context = ActionContext<GetFopClosureConfirmationScreenReq, UserSession>

export type ActionResult = DesignSystemResponse

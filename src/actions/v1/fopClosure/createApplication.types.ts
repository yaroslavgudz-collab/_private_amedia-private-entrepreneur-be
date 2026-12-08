import { ActionContext, Empty, UserSession } from '@diia-inhouse/types'

import { CreateFopClosureApplicationResponse } from '#generated/index.js'

export type Context = ActionContext<Empty, UserSession>

export type ActionResult = CreateFopClosureApplicationResponse

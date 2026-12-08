import { ActionContext, Empty, UserSession } from '@diia-inhouse/types'

import { CreateFopClosureApplicationRes } from '#generated/index.js'

export type Context = ActionContext<Empty, UserSession>

export type ActionResult = CreateFopClosureApplicationRes

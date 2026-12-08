import { ActionContext, UserSession } from '@diia-inhouse/types'

import { SaveFopClosureApplicationContactsReq, SaveFopClosureApplicationContactsRes } from '#generated/index.js'

export type Context = ActionContext<SaveFopClosureApplicationContactsReq, UserSession>

export type ActionResult = SaveFopClosureApplicationContactsRes

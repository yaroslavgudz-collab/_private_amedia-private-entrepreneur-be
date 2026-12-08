import { ActionContext, UserSession } from '@diia-inhouse/types'

import { SaveFopClosureApplicationContactsRequest, SaveFopClosureApplicationContactsResponse } from '#generated/index.js'

export type Context = ActionContext<SaveFopClosureApplicationContactsRequest, UserSession>

export type ActionResult = SaveFopClosureApplicationContactsResponse

import { ActionContext, UserActionHeaders, UserSession } from '@diia-inhouse/types'

import { SaveFopClosureApplicationSignatureRequest, SaveFopClosureApplicationSignatureResponse } from '#generated/index.js'

export type Context = ActionContext<SaveFopClosureApplicationSignatureRequest, UserSession, UserActionHeaders>

export type ActionResult = SaveFopClosureApplicationSignatureResponse

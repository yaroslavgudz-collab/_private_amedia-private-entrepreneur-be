import { ActionContext, UserActionHeaders, UserSession } from '@diia-inhouse/types'

import { SaveFopClosureApplicationSignatureReq, SaveFopClosureApplicationSignatureRes } from '#generated/index.js'

export type Context = ActionContext<SaveFopClosureApplicationSignatureReq, UserSession, UserActionHeaders>

export type ActionResult = SaveFopClosureApplicationSignatureRes

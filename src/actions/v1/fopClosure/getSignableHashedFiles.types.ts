import { ActionContext, UserActionHeaders, UserSession } from '@diia-inhouse/types'

import { GetFopClosureSignableHashedFilesReq, GetFopClosureSignableHashedFilesRes } from '#generated/index.js'

export type Context = ActionContext<GetFopClosureSignableHashedFilesReq, UserSession, UserActionHeaders>

export type ActionResult = GetFopClosureSignableHashedFilesRes

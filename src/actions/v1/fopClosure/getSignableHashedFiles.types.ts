import { ActionContext, UserActionHeaders, UserSession } from '@diia-inhouse/types'

import { GetFopClosureSignableHashedFilesRequest, GetFopClosureSignableHashedFilesResponse } from '#generated/index.js'

export type Context = ActionContext<GetFopClosureSignableHashedFilesRequest, UserSession, UserActionHeaders>

export type ActionResult = GetFopClosureSignableHashedFilesResponse

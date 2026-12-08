import type { CreateNotificationWithPushesParams } from '@diia-inhouse/types'

export const MessageTemplateCodes = {
    ApplicationRejected: '183111001',
    ApplicationAccepted: '183111002',
    ApplicationNotSent: '183111003',
    ApplicationCancelled: '183111004',
    ApplicationUnconfirmed: '183111005',
} as const

export type MessageTemplateCode = (typeof MessageTemplateCodes)[keyof typeof MessageTemplateCodes]

export interface FopClosureNotifyParams {
    templateCode: MessageTemplateCode
    userIdentifier: string
    applicationId: string
    templateParams?: CreateNotificationWithPushesParams['templateParams']
}

export const MessageActionTypes = {
    FopClosure: 'FOPclosure',
} as const

export type MessageActionType = (typeof MessageActionTypes)[keyof typeof MessageActionTypes]

export const MessageActionSubtypes = {
    HomeFopClosure: 'home_FOP_closure',
} as const

export type MessageActionSubtype = (typeof MessageActionSubtypes)[keyof typeof MessageActionSubtypes]

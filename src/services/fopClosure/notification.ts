import { EventBus } from '@diia-inhouse/diia-queue'
import { CreateNotificationWithPushesParams, DurationMs, Logger, MessageAction, TemplateStub } from '@diia-inhouse/types'

import { InternalEvents } from '#configs/queue.types.js'

import {
    FopClosureNotifyParams,
    MessageActionSubtypes,
    MessageActionTypes,
    MessageTemplateCode,
    MessageTemplateCodes,
} from './notification.types.js'

export default class FopClosureNotificationService {
    constructor(
        private readonly logger: Logger,
        private readonly eventBus: EventBus,
    ) {}

    async notifyAboutApplicationRejected(userIdentifier: string, applicationId: string, rejectionReason?: string): Promise<void> {
        const templateParams = rejectionReason ? { [TemplateStub.Reason]: rejectionReason } : undefined

        await this.notify({ templateCode: MessageTemplateCodes.ApplicationRejected, userIdentifier, applicationId, templateParams })
    }

    async notifyAboutApplicationAccepted(userIdentifier: string, applicationId: string): Promise<void> {
        await this.notify({ templateCode: MessageTemplateCodes.ApplicationAccepted, userIdentifier, applicationId })
    }

    async notifyAboutApplicationNotSent(userIdentifier: string, applicationId: string): Promise<void> {
        await this.notify({ templateCode: MessageTemplateCodes.ApplicationNotSent, userIdentifier, applicationId })
    }

    async notifyAboutApplicationUnconfirmed(userIdentifier: string, applicationId: string): Promise<void> {
        await this.notify({ templateCode: MessageTemplateCodes.ApplicationUnconfirmed, userIdentifier, applicationId })
    }

    async notifyAboutApplicationCancelled(userIdentifier: string, applicationId: string): Promise<void> {
        await this.notify({ templateCode: MessageTemplateCodes.ApplicationCancelled, userIdentifier, applicationId })
    }

    private async notify(params: FopClosureNotifyParams): Promise<void> {
        const { templateCode, userIdentifier, applicationId, templateParams } = params

        const payload: CreateNotificationWithPushesParams<MessageTemplateCode> = {
            templateCode,
            userIdentifier,
            templateParams,
            action: this.getHomeAction(),
            resourceId: applicationId,
        }

        try {
            await this.eventBus.publish(InternalEvents.NotifyWithPushes, payload, {
                publishTimeout: DurationMs.Second,
                throwOnPublishTimeout: false,
            })
        } catch (err) {
            this.logger.error('Failed to push a notification', { err, templateCode, applicationId })
        }
    }

    private getHomeAction(): MessageAction {
        return {
            type: MessageActionTypes.FopClosure,
            subtype: MessageActionSubtypes.HomeFopClosure,
        }
    }
}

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

        await this.notify({
            templateCode: MessageTemplateCodes.ApplicationRejected,
            userIdentifier,
            resourceId: applicationId,
            templateParams,
        })
    }

    async notifyAboutApplicationAccepted(userIdentifier: string, applicationId: string): Promise<void> {
        await this.notify({ templateCode: MessageTemplateCodes.ApplicationAccepted, userIdentifier, resourceId: applicationId })
    }

    async notifyAboutApplicationNotSent(userIdentifier: string, applicationId: string): Promise<void> {
        await this.notify({ templateCode: MessageTemplateCodes.ApplicationNotSent, userIdentifier, resourceId: applicationId })
    }

    async notifyAboutApplicationUnconfirmed(userIdentifier: string, applicationId: string): Promise<void> {
        await this.notify({ templateCode: MessageTemplateCodes.ApplicationUnconfirmed, userIdentifier, resourceId: applicationId })
    }

    async notifyAboutApplicationCancelled(userIdentifier: string): Promise<void> {
        await this.notify({ templateCode: MessageTemplateCodes.ApplicationCancelled, userIdentifier })
    }

    private async notify(params: FopClosureNotifyParams): Promise<void> {
        const { templateCode, userIdentifier, resourceId, templateParams } = params

        const payload: CreateNotificationWithPushesParams<MessageTemplateCode> = {
            templateCode,
            userIdentifier,
            templateParams,
            action: this.getHomeAction(),
            resourceId,
        }

        try {
            await this.eventBus.publish(InternalEvents.NotifyWithPushes, payload, {
                publishTimeout: DurationMs.Second,
                throwOnPublishTimeout: false,
            })
        } catch (err) {
            this.logger.error('Failed to push a notification', { err, templateCode, resourceId })
        }
    }

    private getHomeAction(): MessageAction {
        return {
            type: MessageActionTypes.FopClosure,
            subtype: MessageActionSubtypes.HomeFopClosure,
        }
    }
}

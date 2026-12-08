import { AttentionIconMessageMlc, BackgroundMode, Icon, PaddingModeType } from '@diia-inhouse/design-system'

import { LocaleKey, LocaleOptions, LocalesFopClosure } from '#views/types.js'

export class FopClosureSharedAttentionIconMessageMlcView {
    constructor(private readonly localesFopClosure: LocalesFopClosure) {}

    toScreen(textKey: LocaleKey, options?: LocaleOptions): AttentionIconMessageMlc {
        return {
            paddingMode: { top: PaddingModeType.none, side: PaddingModeType.none },
            text: this.localesFopClosure(textKey, options),
            backgroundMode: BackgroundMode.note,
            smallIconAtm: {
                code: Icon.ellipseInfo,
                componentId: 'small_icon',
                accessibilityDescription: this.localesFopClosure('shared.attentionIconMessageMlc.smallIconAtm.accessibilityDescription'),
            },
            componentId: 'attention_icon_message',
            parameters: [],
        }
    }
}

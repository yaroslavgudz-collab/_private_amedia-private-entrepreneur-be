import { PaddingModeType } from '@diia-inhouse/design-system'

import { FopClosureSharedAttentionIconMessageMlcView } from '#views/fopClosure/shared/attentionIconMessageMlc/view.js'
import { LocalesFopClosure, WrappedTextBlockOrg } from '#views/types.js'

export class FopClosureSharedIntroTextBlockOrgView {
    constructor(
        private readonly localesFopClosure: LocalesFopClosure,

        private readonly fopClosureSharedAttentionIconMessageMlcView: FopClosureSharedAttentionIconMessageMlcView,
    ) {}

    toWrappedScreen(): WrappedTextBlockOrg {
        return {
            textBlockOrg: {
                paddingMode: { top: PaddingModeType.large, side: PaddingModeType.medium },
                title: this.localesFopClosure('shared.body.introTextBlockOrg.title'),
                attentionIconMessageMlc: this.fopClosureSharedAttentionIconMessageMlcView.toScreen(
                    'shared.body.introTextBlockOrg.attentionIconMessageMlc.text',
                ),
                componentId: 'text_block',
                items: [],
                listItems: [],
                parameters: [],
            },
        }
    }
}

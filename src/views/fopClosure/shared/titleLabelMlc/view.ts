import { PaddingModeType } from '@diia-inhouse/design-system'

import { LocalesFopClosure, WrappedTitleLabelMlc } from '#views/types.js'

export class FopClosureSharedTitleLabelMlcView {
    constructor(private readonly localesFopClosure: LocalesFopClosure) {}

    toWrappedScreen(): WrappedTitleLabelMlc {
        return {
            titleLabelMlc: {
                paddingMode: { top: PaddingModeType.medium, side: PaddingModeType.medium },
                label: this.localesFopClosure('shared.body.titleLabelMlc.label'),
                componentId: 'title_label',
            },
        }
    }
}

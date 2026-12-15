import { Icon, SmallIconAtm } from '@diia-inhouse/design-system'

import { ActionTypes } from '#services/fopClosure/fopClosure.types.js'

import { LocalesFopClosure } from '#views/types.js'

export class FopClosureSharedFaqSmallIconAtmView {
    private readonly faqResource = 'fopClosure'

    constructor(private readonly localesFopClosure: LocalesFopClosure) {}

    toScreen(): SmallIconAtm {
        return {
            code: Icon.whiteFaq,
            accessibilityDescription: this.localesFopClosure('topGroup.navigationPanelMlcV2.iconRight.accessibilityDescription'),
            action: { type: ActionTypes.Faq, resource: this.faqResource },
        }
    }
}

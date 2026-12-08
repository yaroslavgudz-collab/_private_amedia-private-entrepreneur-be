import { FopClosureSharedFaqSmallIconAtmView } from '#views/fopClosure/shared/faqSmallIconAtm/view.js'
import { ViewScreen } from '#views/shared/topGroup/types.js'
import { SharedTopGroupView } from '#views/shared/topGroup/view.js'
import { LocalesFopClosure } from '#views/types.js'

export class FopClosureSharedHomeTopGroupView {
    constructor(
        private readonly localesFopClosure: LocalesFopClosure,

        private readonly sharedTopGroupView: SharedTopGroupView,
        private readonly fopClosureSharedFaqSmallIconAtmView: FopClosureSharedFaqSmallIconAtmView,
    ) {}

    toScreen(): ViewScreen {
        return this.sharedTopGroupView.toScreen({
            title: this.localesFopClosure('topGroup.navigationPanelMlcV2.title'),
            isClosed: false,
            iconRight: this.fopClosureSharedFaqSmallIconAtmView.toScreen(),
        })
    }
}

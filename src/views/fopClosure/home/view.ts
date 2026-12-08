import { SharedProcessCodeView } from '#views/shared/processCode/view.js'
import { ViewScreen } from '#views/shared/screen/types.js'

import { FopClosureHomeApplicationView } from './application/view.js'
import { FopClosureHomeOnboardingView } from './onboarding/view.js'
import { FopClosureHomeRestrictionView } from './restriction/view.js'
import { ViewParams } from './types.js'

export class FopClosureHomeView {
    constructor(
        private readonly fopClosureHomeOnboardingView: FopClosureHomeOnboardingView,
        private readonly fopClosureHomeApplicationView: FopClosureHomeApplicationView,
        private readonly fopClosureHomeRestrictionView: FopClosureHomeRestrictionView,
        private readonly sharedProcessCodeView: SharedProcessCodeView,
    ) {}

    toScreen(params: ViewParams): ViewScreen {
        if ('processCode' in params) {
            return this.sharedProcessCodeView.toScreen({ processCode: params.processCode })
        }

        if ('restriction' in params) {
            return this.fopClosureHomeRestrictionView.toScreen({ restriction: params.restriction })
        }

        if (!params.application) {
            return this.fopClosureHomeOnboardingView.toScreen()
        }

        return this.fopClosureHomeApplicationView.toScreen({ data: params.application })
    }
}

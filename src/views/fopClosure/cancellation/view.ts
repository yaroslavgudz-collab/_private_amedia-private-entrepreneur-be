import { DSTopGroupItem, Icon, PaddingModeType } from '@diia-inhouse/design-system'

import { ActionTypes } from '#services/fopClosure/fopClosure.types.js'

import { SharedProcessCodeView } from '#views/shared/processCode/view.js'
import { ViewScreen } from '#views/shared/screen/types.js'
import { SharedTopGroupView } from '#views/shared/topGroup/view.js'
import { LocalesFopClosure, WrappedBtnPrimaryDefaultAtm, WrappedFinalScreenBlockMlc } from '#views/types.js'

export class FopClosureCancellationView {
    constructor(
        private readonly localesFopClosure: LocalesFopClosure,
        private readonly sharedTopGroupView: SharedTopGroupView,
        private readonly sharedProcessCodeView: SharedProcessCodeView,
    ) {}

    toScreen(processCode?: number): ViewScreen {
        if (processCode) {
            return this.sharedProcessCodeView.toScreen({ processCode })
        }

        return {
            topGroup: this.getTopGroup(),
            body: [],
            centeredBody: this.getCenteredBody(),
            bottomGroup: this.getBottomGroup(),
        }
    }

    private getTopGroup(): DSTopGroupItem[] {
        return this.sharedTopGroupView.toScreen({
            title: this.localesFopClosure('topGroup.navigationPanelMlcV2.title'),
            hasBackIcon: false,
        })
    }

    private getCenteredBody(): [WrappedFinalScreenBlockMlc] {
        return [
            {
                finalScreenBlockMlc: {
                    paddingMode: { top: PaddingModeType.none, side: PaddingModeType.none },
                    title: this.localesFopClosure('cancellation.centeredBody.finalScreenBlockMlc.title'),
                    subtitle: this.localesFopClosure('cancellation.centeredBody.finalScreenBlockMlc.subtitle'),
                    extraLargeIconAtm: {
                        code: Icon.doneBlackSquare,
                        componentId: 'extra_large_icon',
                        accessibilityDescription: this.localesFopClosure(
                            'cancellation.centeredBody.finalScreenBlockMlc.extraLargeIconAtm.accessibilityDescription',
                        ),
                    },
                    componentId: 'final_screen_block',
                },
            },
        ]
    }

    private getBottomGroup(): [WrappedBtnPrimaryDefaultAtm] {
        return [
            {
                btnPrimaryDefaultAtm: {
                    label: this.localesFopClosure('cancellation.bottomGroup.btnPrimaryDefaultAtm.label'),
                    componentId: 'btn_primary_default',
                    actions: [],
                    action: { type: ActionTypes.Home },
                },
            },
        ]
    }
}

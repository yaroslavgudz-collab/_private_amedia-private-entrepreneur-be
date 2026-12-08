import { DSBodyItem, Icon, PaddingModeType } from '@diia-inhouse/design-system'

import { ActionTypes } from '#services/fopClosure/fopClosure.types.js'

import { FopClosureSharedHomeTopGroupView } from '#views/fopClosure/shared/homeTopGroup/view.js'
import { FopClosureSharedIntroTextBlockOrgView } from '#views/fopClosure/shared/introTextBlockOrg/view.js'
import { FopClosureSharedTitleLabelMlcView } from '#views/fopClosure/shared/titleLabelMlc/view.js'
import { ViewScreen } from '#views/shared/screen/types.js'
import { LocalesFopClosure, WrappedBtnPrimaryDefaultAtm, WrappedTableAccordionOrg } from '#views/types.js'

export class FopClosureHomeOnboardingView {
    private readonly stepItems = [
        { componentId: 'table_item_vertical', localeKey: 'home.onboarding.body.stepsBlock.step1' },
        { componentId: 'table_item_vertical_2', localeKey: 'home.onboarding.body.stepsBlock.step2' },
        { componentId: 'table_item_vertical_3', localeKey: 'home.onboarding.body.stepsBlock.step3' },
    ] as const

    constructor(
        private readonly localesFopClosure: LocalesFopClosure,
        private readonly fopClosureSharedHomeTopGroupView: FopClosureSharedHomeTopGroupView,
        private readonly fopClosureSharedTitleLabelMlcView: FopClosureSharedTitleLabelMlcView,
        private readonly fopClosureSharedIntroTextBlockOrgView: FopClosureSharedIntroTextBlockOrgView,
    ) {}

    toScreen(): ViewScreen {
        return {
            topGroup: this.fopClosureSharedHomeTopGroupView.toScreen(),
            body: this.getBody(),
            centeredBody: [],
            bottomGroup: this.getBottomGroup(),
        }
    }

    private getBody(): DSBodyItem[] {
        return [
            this.fopClosureSharedTitleLabelMlcView.toWrappedScreen(),
            this.fopClosureSharedIntroTextBlockOrgView.toWrappedScreen(),
            this.getStepsTableAccordionOrg(),
        ]
    }

    private getBottomGroup(): WrappedBtnPrimaryDefaultAtm[] {
        return [
            {
                btnPrimaryDefaultAtm: {
                    label: this.localesFopClosure('home.bottomGroup.btnCreateApplication.label'),
                    componentId: 'btn_primary_default',
                    actions: [],
                    action: { type: ActionTypes.ApplicationClosureStart },
                },
            },
        ]
    }

    private getStepsTableAccordionOrg(): WrappedTableAccordionOrg {
        return {
            tableAccordionOrg: {
                paddingMode: { top: PaddingModeType.medium, side: PaddingModeType.medium },
                items: [
                    {
                        accordionOrg: {
                            paddingMode: { top: PaddingModeType.none, side: PaddingModeType.none },
                            heading: this.localesFopClosure('home.onboarding.body.stepsBlock.heading'),
                            states: {
                                isExpanded: true,
                                expandedIcon: {
                                    code: Icon.chevronUp,
                                    accessibilityDescription: this.localesFopClosure(
                                        'home.onboarding.body.stepsBlock.expandedIcon.accessibilityDescription',
                                    ),
                                },
                                collapsedIcon: {
                                    code: Icon.chevronDown,
                                    accessibilityDescription: this.localesFopClosure(
                                        'home.onboarding.body.stepsBlock.collapsedIcon.accessibilityDescription',
                                    ),
                                },
                            },
                            expandedContent: {
                                items: this.stepItems.map(({ componentId, localeKey }, index) => ({
                                    tableItemVerticalMlc: {
                                        paddingMode: { top: PaddingModeType.none, side: PaddingModeType.none },
                                        label: this.localesFopClosure(localeKey),
                                        pointSupportingValue: `${index + 1}.`,
                                        componentId,
                                        valueImages: [],
                                        valueIcons: [],
                                        valueParameters: [],
                                    },
                                })),
                            },
                            componentId: 'accordion',
                        },
                    },
                ],
                componentId: 'table_accordion',
            },
        }
    }
}

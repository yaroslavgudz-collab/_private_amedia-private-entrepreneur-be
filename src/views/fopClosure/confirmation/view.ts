import { DSBodyItem, DSTopGroupItem, PaddingModeType, TableBlockOrgV2Item } from '@diia-inhouse/design-system'

import { ApplicationConfirmationData } from '#services/fopClosure/confirmation.types.js'
import { ActionTypes } from '#services/fopClosure/fopClosure.types.js'

import { FopClosureSharedAttentionIconMessageMlcView } from '#views/fopClosure/shared/attentionIconMessageMlc/view.js'
import { SharedProcessCodeView } from '#views/shared/processCode/view.js'
import { ViewScreen } from '#views/shared/screen/types.js'
import { SharedTopGroupView } from '#views/shared/topGroup/view.js'
import {
    LocalesFopClosure,
    WrappedBtnPlainAtm,
    WrappedBtnPrimaryDefaultAtm,
    WrappedTableBlockOrgV2,
    WrappedTitleCentralizedMlc,
} from '#views/types.js'

import { ViewParams } from './types.js'

export class FopClosureConfirmationView {
    constructor(
        private readonly localesFopClosure: LocalesFopClosure,
        private readonly sharedTopGroupView: SharedTopGroupView,
        private readonly sharedProcessCodeView: SharedProcessCodeView,
        private readonly fopClosureSharedAttentionIconMessageMlcView: FopClosureSharedAttentionIconMessageMlcView,
    ) {}

    toScreen(params: ViewParams): ViewScreen {
        if (params.isStatusChanged) {
            return this.sharedProcessCodeView.toScreen({ processCode: params.processCode })
        }

        return {
            topGroup: this.getTopGroup(),
            body: this.getBody(params),
            centeredBody: [],
            bottomGroup: this.getBottomGroup(),
        }
    }

    private getTopGroup(): DSTopGroupItem[] {
        return this.sharedTopGroupView.toScreen({
            title: this.localesFopClosure('topGroup.navigationPanelMlcV2.title'),
        })
    }

    private getBody({ fullName, rnokpp, phoneNumber, email }: ApplicationConfirmationData): DSBodyItem[] {
        return [this.getTitleCentralizedMlc(), this.getPersonalDataBlock(fullName, rnokpp), this.getContactsBlock(phoneNumber, email)]
    }

    private getBottomGroup(): [WrappedBtnPrimaryDefaultAtm, WrappedBtnPlainAtm] {
        return [
            {
                btnPrimaryDefaultAtm: {
                    label: this.localesFopClosure('confirmation.bottomGroup.btnPrimaryDefaultAtm.label'),
                    componentId: 'btn_primary_default',
                    actions: [],
                    action: { type: ActionTypes.Sign },
                },
            },
            {
                btnPlainAtm: {
                    label: this.localesFopClosure('confirmation.bottomGroup.btnPlainAtm.label'),
                    componentId: 'btn_plain',
                    action: { type: ActionTypes.CancelApplicationClosure },
                },
            },
        ]
    }

    private getTitleCentralizedMlc(): WrappedTitleCentralizedMlc {
        return {
            titleCentralizedMlc: {
                paddingMode: { top: PaddingModeType.medium, side: PaddingModeType.medium },
                label: this.localesFopClosure('confirmation.body.titleCentralizedMlc.label'),
                componentId: 'title_centralized',
            },
        }
    }

    private getPersonalDataBlock(fullName: string, rnokpp: string): WrappedTableBlockOrgV2 {
        return {
            tableBlockOrgV2: {
                paddingMode: { top: PaddingModeType.large, side: PaddingModeType.medium },
                tableMainHeadingMlc: {
                    paddingMode: { top: PaddingModeType.none, side: PaddingModeType.none },
                    label: this.localesFopClosure('confirmation.body.personalDataBlock.label'),
                    componentId: 'table_main_heading',
                    parameters: [],
                },
                attentionIconMessageMlc: this.fopClosureSharedAttentionIconMessageMlcView.toScreen(
                    'confirmation.body.personalDataBlock.attentionIconMessageMlc.text',
                ),
                items: [
                    this.getItem(this.localesFopClosure('confirmation.body.personalDataBlock.fullName'), fullName, 'table_item_vertical'),
                    this.getItem(this.localesFopClosure('confirmation.body.personalDataBlock.rnokpp'), rnokpp, 'table_item_vertical_2'),
                ],
                componentId: 'table_block',
            },
        }
    }

    private getContactsBlock(phoneNumber: string, email: string): WrappedTableBlockOrgV2 {
        return {
            tableBlockOrgV2: {
                paddingMode: { top: PaddingModeType.medium, side: PaddingModeType.medium },
                tableMainHeadingMlc: {
                    paddingMode: { top: PaddingModeType.none, side: PaddingModeType.none },
                    label: this.localesFopClosure('confirmation.body.contactsBlock.label'),
                    componentId: 'table_main_heading_2',
                    parameters: [],
                },
                items: [
                    this.getItem(
                        this.localesFopClosure('confirmation.body.contactsBlock.phoneNumber'),
                        phoneNumber,
                        'table_item_vertical_3',
                    ),
                    this.getItem(this.localesFopClosure('confirmation.body.contactsBlock.email'), email, 'table_item_vertical_4'),
                ],
                componentId: 'table_block_2',
            },
        }
    }

    private getItem(label: string, value: string, componentId: string): TableBlockOrgV2Item {
        return {
            tableItemVerticalMlc: {
                paddingMode: { top: PaddingModeType.none, side: PaddingModeType.none },
                label,
                value,
                componentId,
                valueImages: [],
                valueIcons: [],
                valueParameters: [],
            },
        }
    }
}

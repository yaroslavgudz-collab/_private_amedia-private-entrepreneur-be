import {
    AttentionIconMessageMlc,
    ChipStatusAtmType,
    DSBodyItem,
    Icon,
    OutlineButtonOrg,
    PaddingModeType,
    TableBlockOrgV2Item,
} from '@diia-inhouse/design-system'
import { InternalServerError } from '@diia-inhouse/errors'
import type { Utils } from '@diia-inhouse/utils'

import { ActionType, ActionTypes, HomeActionSubtypes } from '#services/fopClosure/fopClosure.types.js'
import { FopClosureApplicationDetails } from '#services/fopClosure/serviceInfo.types.js'

import {
    FopClosureApplicationDraftStatuses,
    FopClosureApplicationReasonCodes,
    FopClosureApplicationStatus,
    FopClosureApplicationStatuses,
} from '#models/fopClosureApplication.types.js'

import { FopClosureSharedAttentionIconMessageMlcView } from '#views/fopClosure/shared/attentionIconMessageMlc/view.js'
import { FopClosureSharedHomeTopGroupView } from '#views/fopClosure/shared/homeTopGroup/view.js'
import { FopClosureSharedTitleLabelMlcView } from '#views/fopClosure/shared/titleLabelMlc/view.js'
import { ViewScreen } from '#views/shared/screen/types.js'
import {
    LocalesFopClosure,
    WrappedBtnPlainAtm,
    WrappedBtnPrimaryDefaultAtm,
    WrappedOutlineButtonOrg,
    WrappedTableBlockOrgV2,
} from '#views/types.js'

import { StatusChip, ViewParams, VisibleStatus } from './types.js'

export class FopClosureHomeApplicationView {
    private readonly applicationDateFormat = 'd MMMM yyyy, HH:mm'

    private readonly statusChipRecord: Record<VisibleStatus, StatusChip> = {
        [FopClosureApplicationStatuses.Draft]: { localeKey: 'home.application.chipStatusAtm.draft', type: ChipStatusAtmType.blue },
        [FopClosureApplicationStatuses.SignatureAwaiting]: {
            localeKey: 'home.application.chipStatusAtm.signatureAwaiting',
            type: ChipStatusAtmType.blue,
        },
        [FopClosureApplicationStatuses.Sending]: { localeKey: 'home.application.chipStatusAtm.sending', type: ChipStatusAtmType.pending },
        [FopClosureApplicationStatuses.Accepted]: { localeKey: 'home.application.chipStatusAtm.accepted', type: ChipStatusAtmType.success },
        [FopClosureApplicationStatuses.Rejected]: { localeKey: 'home.application.chipStatusAtm.rejected', type: ChipStatusAtmType.fail },
        [FopClosureApplicationStatuses.Expired]: { localeKey: 'home.application.chipStatusAtm.expired', type: ChipStatusAtmType.fail },
    }

    private readonly draftStatuses: ReadonlySet<FopClosureApplicationStatus> = new Set(FopClosureApplicationDraftStatuses)

    constructor(
        private readonly utils: Utils,
        private readonly localesFopClosure: LocalesFopClosure,

        private readonly fopClosureSharedHomeTopGroupView: FopClosureSharedHomeTopGroupView,
        private readonly fopClosureSharedTitleLabelMlcView: FopClosureSharedTitleLabelMlcView,
        private readonly fopClosureSharedAttentionIconMessageMlcView: FopClosureSharedAttentionIconMessageMlcView,
    ) {}

    toScreen({ data }: ViewParams): ViewScreen {
        return {
            topGroup: this.fopClosureSharedHomeTopGroupView.toScreen(),
            body: this.getBody(data),
            centeredBody: [],
            bottomGroup: this.getBottomGroup(data),
        }
    }

    private getBody(data: FopClosureApplicationDetails): DSBodyItem[] {
        return [this.fopClosureSharedTitleLabelMlcView.toWrappedScreen(), this.getTableBlockOrgV2(data), ...this.getOutlineButtonOrg(data)]
    }

    private getBottomGroup(data: FopClosureApplicationDetails): (WrappedBtnPrimaryDefaultAtm | WrappedBtnPlainAtm)[] {
        const { status, applicationId } = data

        if (status === FopClosureApplicationStatuses.Draft) {
            return [this.getContinueBtnPrimaryDefaultAtm(applicationId), this.getCancelBtnPlainAtm(applicationId)]
        }

        if (status === FopClosureApplicationStatuses.SignatureAwaiting) {
            return [this.getSignBtnPrimaryDefaultAtm(applicationId), this.getCancelBtnPlainAtm(applicationId)]
        }

        if (status === FopClosureApplicationStatuses.Rejected || status === FopClosureApplicationStatuses.Expired) {
            return [
                {
                    btnPrimaryDefaultAtm: {
                        label: this.localesFopClosure('home.bottomGroup.btnNewApplication.label'),
                        componentId: 'btn_primary_default',
                        actions: [],
                        action: { type: ActionTypes.Home, subtype: HomeActionSubtypes.NewApplication },
                    },
                },
            ]
        }

        if (status === FopClosureApplicationStatuses.Accepted) {
            return [this.getFopDetailsBtnPlainAtm()]
        }

        return []
    }

    private getContinueBtnPrimaryDefaultAtm(applicationId: string): WrappedBtnPrimaryDefaultAtm {
        return {
            btnPrimaryDefaultAtm: {
                label: this.localesFopClosure('home.bottomGroup.btnContinueApplication.label'),
                componentId: 'btn_primary_default',
                actions: [],
                action: { type: ActionTypes.ApplicationClosureContacts, resource: applicationId },
            },
        }
    }

    private getSignBtnPrimaryDefaultAtm(applicationId: string): WrappedBtnPrimaryDefaultAtm {
        return {
            btnPrimaryDefaultAtm: {
                label: this.localesFopClosure('home.bottomGroup.btnSignApplication.label'),
                componentId: 'btn_primary_default',
                actions: [],
                action: { type: ActionTypes.ApplicationClosureData, resource: applicationId },
            },
        }
    }

    private getFopDetailsBtnPlainAtm(): WrappedBtnPlainAtm {
        return {
            btnPlainAtm: {
                label: this.localesFopClosure('home.bottomGroup.btnFopDetails.label'),
                componentId: 'btn_plain',
                action: { type: ActionTypes.FopDetails },
            },
        }
    }

    private getCancelBtnPlainAtm(applicationId: string): WrappedBtnPlainAtm {
        return {
            btnPlainAtm: {
                label: this.localesFopClosure('home.bottomGroup.btnCancelApplication.label'),
                componentId: 'btn_plain',
                action: { type: ActionTypes.CancelApplicationClosure, resource: applicationId },
            },
        }
    }

    private getTableBlockOrgV2(data: FopClosureApplicationDetails): WrappedTableBlockOrgV2 {
        const { fullName, rnokpp } = data

        const chip = this.getStatusChip(data.status)
        const description = this.getDescription(data)
        const attentionIconMessageMlc = this.getAttentionIconMessageMlc(data)

        return {
            tableBlockOrgV2: {
                paddingMode: { top: PaddingModeType.large, side: PaddingModeType.medium },
                chipStatusAtm: {
                    name: this.localesFopClosure(chip.localeKey),
                    type: chip.type,
                    code: chip.type,
                    componentId: 'chip_status',
                },
                tableMainHeadingMlc: {
                    paddingMode: { top: PaddingModeType.none, side: PaddingModeType.none },
                    label: this.localesFopClosure('home.application.tableMainHeadingMlc.label', {
                        date: this.formatApplicationDate(data),
                    }),
                    ...(description && { description }),
                    componentId: 'table_main_heading',
                    parameters: [],
                },
                items: [
                    this.getItem(this.localesFopClosure('home.application.tableItemVerticalMlc.fullName'), fullName, 'table_item_vertical'),
                    this.getItem(this.localesFopClosure('home.application.tableItemVerticalMlc.rnokpp'), rnokpp, 'table_item_vertical_2'),
                ],
                ...(attentionIconMessageMlc && { attentionIconMessageMlc }),
                componentId: 'table_block',
            },
        }
    }

    private getDescription({ status, reasonCode, rejectionReason }: FopClosureApplicationDetails): string | undefined {
        if (status === FopClosureApplicationStatuses.Rejected && rejectionReason) {
            return this.localesFopClosure('home.application.tableMainHeadingMlc.description.rejected', { reason: rejectionReason })
        }

        if (status === FopClosureApplicationStatuses.Expired) {
            return reasonCode === FopClosureApplicationReasonCodes.SendingFailed
                ? this.localesFopClosure('home.application.tableMainHeadingMlc.description.sendingFailed')
                : this.localesFopClosure('home.application.tableMainHeadingMlc.description.sendingUnconfirmed')
        }
    }

    private getStatusChip(status: FopClosureApplicationStatus): StatusChip {
        if (!this.isVisibleStatus(status)) {
            throw new InternalServerError(`Unexpected application status on home screen: ${status}`)
        }

        return this.statusChipRecord[status]
    }

    private getAttentionIconMessageMlc(data: FopClosureApplicationDetails): AttentionIconMessageMlc | undefined {
        const { status, draftTtlHours, extractStorageDays } = data

        if (this.draftStatuses.has(status)) {
            return this.fopClosureSharedAttentionIconMessageMlcView.toScreen('home.application.attentionIconMessageMlc.text.draft', {
                hours: draftTtlHours,
            })
        }

        if (status === FopClosureApplicationStatuses.Accepted) {
            return this.fopClosureSharedAttentionIconMessageMlcView.toScreen('home.application.attentionIconMessageMlc.text.accepted', {
                days: extractStorageDays,
            })
        }
    }

    private getOutlineButtonOrg({
        applicationFileUrl,
        extractFileUrl,
        applicationId,
    }: FopClosureApplicationDetails): WrappedOutlineButtonOrg[] {
        const items: OutlineButtonOrg['items'] = []

        if (applicationFileUrl) {
            items.push(
                this.getOutlineButtonMlc(
                    this.localesFopClosure('home.application.outlineButtonMlc.title'),
                    ActionTypes.PdfApplicationClosure,
                    applicationFileUrl,
                    `fop-closure-${applicationId}.pdf`,
                    'outline_button_2',
                ),
            )
        }

        if (extractFileUrl) {
            items.push(
                this.getOutlineButtonMlc(
                    this.localesFopClosure('home.application.outlineButtonMlc.extract.title'),
                    ActionTypes.PdfResultApplicationClosure,
                    extractFileUrl,
                    `fop-closure-extract-${applicationId}.pdf`,
                    'outline_button_3',
                ),
            )
        }

        if (items.length === 0) {
            return []
        }

        return [
            {
                outlineButtonOrg: {
                    paddingMode: { top: PaddingModeType.medium, side: PaddingModeType.medium },
                    items,
                    componentId: 'outline_button',
                },
            },
        ]
    }

    private getOutlineButtonMlc(
        title: string,
        type: ActionType,
        resource: string,
        subresource: string,
        componentId: string,
    ): OutlineButtonOrg['items'][number] {
        return {
            outlineButtonMlc: {
                paddingMode: { top: PaddingModeType.none, side: PaddingModeType.none },
                title,
                iconLeft: {
                    code: Icon.filePdf,
                    accessibilityDescription: this.localesFopClosure('home.application.outlineButtonMlc.iconLeft.accessibilityDescription'),
                },
                action: { type, resource, subresource },
                componentId,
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

    private formatApplicationDate({ status, createdAt, submittedAt }: FopClosureApplicationDetails): string {
        if (this.draftStatuses.has(status)) {
            return this.utils.application.formatDate(createdAt, this.applicationDateFormat)
        }

        if (!submittedAt) {
            throw new InternalServerError('Application is missing submittedAt on home screen')
        }

        return this.utils.application.formatDate(submittedAt, this.applicationDateFormat)
    }

    private isVisibleStatus(status: FopClosureApplicationStatus): status is VisibleStatus {
        return status in this.statusChipRecord
    }
}

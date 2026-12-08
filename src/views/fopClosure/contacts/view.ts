import { DSBodyItem, DSTopGroupItem, PaddingModeType } from '@diia-inhouse/design-system'
import { Logger } from '@diia-inhouse/types'
import type { Utils } from '@diia-inhouse/utils'
import { emailRuValidation, emailValidation } from '@diia-inhouse/validators'

import { GetApplicationContactsAllowed } from '#services/fopClosure/contacts.types.js'
import { ActionTypes } from '#services/fopClosure/fopClosure.types.js'

import { InputCodes } from '#views/fopClosure/types.js'
import { SharedProcessCodeView } from '#views/shared/processCode/view.js'
import { ViewScreen } from '#views/shared/screen/types.js'
import { SharedTopGroupView } from '#views/shared/topGroup/view.js'
import { LocalesFopClosure, WrappedBtnPrimaryDefaultAtm, WrappedInputBlockOrg, WrappedTitleCentralizedMlc } from '#views/types.js'

import { ViewParams } from './types.js'

export class FopClosureContactsView {
    private readonly uaPhoneCodeId = 'ua'

    private readonly emailPlaceholder = 'diianadiia@gmail.com'

    constructor(
        private readonly logger: Logger,
        private readonly utils: Utils,
        private readonly localesFopClosure: LocalesFopClosure,

        private readonly sharedTopGroupView: SharedTopGroupView,
        private readonly sharedProcessCodeView: SharedProcessCodeView,
    ) {}

    toScreen(params: ViewParams): ViewScreen {
        if (params.isStatusChanged) {
            return this.sharedProcessCodeView.toScreen({ processCode: params.processCode })
        }

        return {
            topGroup: this.getTopGroup(),
            body: this.getBody(params),
            centeredBody: [],
            bottomGroup: this.getBottomGroup(params),
        }
    }

    private getTopGroup(): DSTopGroupItem[] {
        return this.sharedTopGroupView.toScreen({
            title: this.localesFopClosure('topGroup.navigationPanelMlcV2.title'),
        })
    }

    private getBody(params: GetApplicationContactsAllowed): DSBodyItem[] {
        return [this.getTitleCentralizedMlc(), this.getInputBlockOrg(params)]
    }

    private getTitleCentralizedMlc(): WrappedTitleCentralizedMlc {
        return {
            titleCentralizedMlc: {
                paddingMode: { top: PaddingModeType.medium, side: PaddingModeType.medium },
                label: this.localesFopClosure('contacts.body.titleCentralizedMlc.label'),
                componentId: 'title_centralized',
            },
        }
    }

    private getInputBlockOrg({ phoneNumber, email }: GetApplicationContactsAllowed): WrappedInputBlockOrg {
        return {
            inputBlockOrg: {
                paddingMode: { top: PaddingModeType.large, side: PaddingModeType.medium },
                items: [
                    {
                        inputPhoneCodeOrgV2: {
                            paddingMode: { top: PaddingModeType.none, side: PaddingModeType.none },
                            label: this.localesFopClosure('contacts.body.inputPhoneCodeOrgV2.label'),
                            mandatory: true,
                            inputCode: InputCodes.Phone,
                            inputPhoneMlcV2: {
                                ...(phoneNumber && {
                                    value: this.utils.publicService.extractPhoneNumberSafe(phoneNumber, this.uaPhoneCodeId, this.logger),
                                }),
                                componentId: 'input_phone',
                                validation: [],
                            },
                            codeValueId: this.uaPhoneCodeId,
                            codes: this.utils.publicService.getInputPhoneCodeItems([this.uaPhoneCodeId]),
                            componentId: 'input_phone_code',
                        },
                    },
                    {
                        inputTextMlcV2: {
                            paddingMode: { top: PaddingModeType.medium, side: PaddingModeType.none },
                            label: this.localesFopClosure('contacts.body.inputTextMlcV2.label'),
                            inputCode: InputCodes.Email,
                            ...(email && { value: email }),
                            placeholder: this.emailPlaceholder,
                            mandatory: true,
                            validation: [emailValidation, emailRuValidation],
                            componentId: 'input_text',
                        },
                    },
                ],
                componentId: 'input_block',
            },
        }
    }

    private getBottomGroup({ applicationId }: GetApplicationContactsAllowed): [WrappedBtnPrimaryDefaultAtm] {
        return [
            {
                btnPrimaryDefaultAtm: {
                    label: this.localesFopClosure('contacts.bottomGroup.btnPrimaryDefaultAtm.label'),
                    componentId: 'btn_primary_default',
                    actions: [],
                    action: { type: ActionTypes.ApplicationClosureSaveContacts, resource: applicationId },
                },
            },
        ]
    }
}

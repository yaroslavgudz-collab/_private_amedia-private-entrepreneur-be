import {
    AttentionIconMessageMlc,
    BackgroundMode,
    ChipStatusAtmType,
    DSBodyItem,
    DSBottomGroupItem,
    DSTopGroupItem,
    Icon,
    OutlineButtonOrg,
    PaddingModeType,
    TableBlockOrgV2Item,
} from '@diia-inhouse/design-system'
import { PublicServiceUtils } from '@diia-inhouse/utils'
import { emailRuValidation, emailValidation } from '@diia-inhouse/validators'

import { ActionTypes } from '#services/fopClosure/fopClosure.types.js'

import localesCommon from '#locales/uk/common.json' with { type: 'json' }
import localesFopClosure from '#locales/uk/fopClosure.json' with { type: 'json' }
import { StubInfoMessageMlcRestriction } from '#views/fopClosure/home/restriction/types.js'
import { InputCodes } from '#views/fopClosure/types.js'
import { LocaleKey } from '#views/types.js'

export interface ExpectedScreen {
    topGroup: DSTopGroupItem[]
    body: DSBodyItem[]
    centeredBody: DSBodyItem[]
    bottomGroup: DSBottomGroupItem[]
}

const nonePaddingMode = { top: PaddingModeType.none, side: PaddingModeType.none } as const
const mediumPaddingMode = { top: PaddingModeType.medium, side: PaddingModeType.medium } as const
const largePaddingMode = { top: PaddingModeType.large, side: PaddingModeType.medium } as const

export function getExpectedTopGroup(): DSTopGroupItem[] {
    return [
        {
            navigationPanelMlcV2: {
                componentId: 'navigation_panel',
                isClosed: false,
                iconLeft: {
                    code: Icon.back,
                    accessibilityDescription: localesCommon['topGroup.navigationPanelMlcV2.iconAtm.accessibilityDescription'],
                    action: { type: ActionTypes.Back },
                },
                title: localesFopClosure['topGroup.navigationPanelMlcV2.title'],
                iconRight: {
                    code: Icon.whiteFaq,
                    accessibilityDescription: localesFopClosure['topGroup.navigationPanelMlcV2.iconRight.accessibilityDescription'],
                    action: { type: ActionTypes.Faq, resource: 'fopClosure' },
                },
            },
        },
    ]
}

export function getExpectedClosedTopGroup(): DSTopGroupItem[] {
    return [
        {
            navigationPanelMlcV2: {
                componentId: 'navigation_panel',
                isClosed: true,
                iconLeft: {
                    code: Icon.back,
                    accessibilityDescription: localesCommon['topGroup.navigationPanelMlcV2.iconAtm.accessibilityDescription'],
                    action: { type: ActionTypes.Back },
                },
                title: localesFopClosure['topGroup.navigationPanelMlcV2.title'],
            },
        },
    ]
}

export function getExpectedFinalTopGroup(): DSTopGroupItem[] {
    return [
        {
            navigationPanelMlcV2: {
                componentId: 'navigation_panel',
                isClosed: true,
                title: localesFopClosure['topGroup.navigationPanelMlcV2.title'],
            },
        },
    ]
}

export function getExpectedAttentionIconMessageMlc(
    textKey: LocaleKey,
    params: Record<string, string | number> = {},
): AttentionIconMessageMlc {
    let text: string = localesFopClosure[textKey]
    for (const [name, value] of Object.entries(params)) {
        text = text.replace(`{{${name}}}`, String(value))
    }

    return {
        paddingMode: nonePaddingMode,
        text,
        backgroundMode: BackgroundMode.note,
        smallIconAtm: {
            code: Icon.ellipseInfo,
            componentId: 'small_icon',
            accessibilityDescription: localesFopClosure['shared.attentionIconMessageMlc.smallIconAtm.accessibilityDescription'],
        },
        componentId: 'attention_icon_message',
        parameters: [],
    }
}

export function getExpectedTitleLabelMlc(): DSBodyItem {
    return {
        titleLabelMlc: {
            paddingMode: mediumPaddingMode,
            label: localesFopClosure['shared.body.titleLabelMlc.label'],
            componentId: 'title_label',
        },
    }
}

export function getExpectedIntroTextBlockOrg(): DSBodyItem {
    return {
        textBlockOrg: {
            paddingMode: largePaddingMode,
            title: localesFopClosure['shared.body.introTextBlockOrg.title'],
            attentionIconMessageMlc: getExpectedAttentionIconMessageMlc('shared.body.introTextBlockOrg.attentionIconMessageMlc.text'),
            componentId: 'text_block',
            items: [],
            listItems: [],
            parameters: [],
        },
    }
}

export function getExpectedStepsTableAccordionOrg(): DSBodyItem {
    const stepItems = [
        { componentId: 'table_item_vertical', label: localesFopClosure['home.onboarding.body.stepsBlock.step1'] },
        { componentId: 'table_item_vertical_2', label: localesFopClosure['home.onboarding.body.stepsBlock.step2'] },
        { componentId: 'table_item_vertical_3', label: localesFopClosure['home.onboarding.body.stepsBlock.step3'] },
    ]

    return {
        tableAccordionOrg: {
            paddingMode: mediumPaddingMode,
            items: [
                {
                    accordionOrg: {
                        paddingMode: nonePaddingMode,
                        heading: localesFopClosure['home.onboarding.body.stepsBlock.heading'],
                        states: {
                            isExpanded: true,
                            expandedIcon: {
                                code: Icon.chevronUp,
                                accessibilityDescription:
                                    localesFopClosure['home.onboarding.body.stepsBlock.expandedIcon.accessibilityDescription'],
                            },
                            collapsedIcon: {
                                code: Icon.chevronDown,
                                accessibilityDescription:
                                    localesFopClosure['home.onboarding.body.stepsBlock.collapsedIcon.accessibilityDescription'],
                            },
                        },
                        expandedContent: {
                            items: stepItems.map(({ componentId, label }, index) => ({
                                tableItemVerticalMlc: {
                                    paddingMode: nonePaddingMode,
                                    label,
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

export function getExpectedCreateApplicationButton(): DSBottomGroupItem {
    return {
        btnPrimaryDefaultAtm: {
            label: localesFopClosure['home.bottomGroup.btnCreateApplication.label'],
            componentId: 'btn_primary_default',
            actions: [],
            action: { type: ActionTypes.ApplicationClosureStart },
        },
    }
}

export function getExpectedNewApplicationButton(): DSBottomGroupItem {
    return {
        btnPrimaryDefaultAtm: {
            label: localesFopClosure['home.bottomGroup.btnNewApplication.label'],
            componentId: 'btn_primary_default',
            actions: [],
            action: { type: 'home_fop_closure', subtype: 'newApplication' },
        },
    }
}

export function getExpectedSignApplicationButton(applicationId: string): DSBottomGroupItem {
    return {
        btnPrimaryDefaultAtm: {
            label: localesFopClosure['home.bottomGroup.btnSignApplication.label'],
            componentId: 'btn_primary_default',
            actions: [],
            action: { type: ActionTypes.ApplicationClosureData, resource: applicationId },
        },
    }
}

export function getExpectedContinueApplicationButton(applicationId: string): DSBottomGroupItem {
    return {
        btnPrimaryDefaultAtm: {
            label: localesFopClosure['home.bottomGroup.btnContinueApplication.label'],
            componentId: 'btn_primary_default',
            actions: [],
            action: { type: ActionTypes.ApplicationClosureContacts, resource: applicationId },
        },
    }
}

export function getExpectedFopDetailsButton(): DSBottomGroupItem {
    return {
        btnPlainAtm: {
            label: localesFopClosure['home.bottomGroup.btnFopDetails.label'],
            componentId: 'btn_plain',
            action: { type: 'fop_details' },
        },
    }
}

export function getExpectedHomeCancelApplicationButton(applicationId: string): DSBottomGroupItem {
    return {
        btnPlainAtm: {
            label: localesFopClosure['home.bottomGroup.btnCancelApplication.label'],
            componentId: 'btn_plain',
            action: { type: ActionTypes.CancelApplicationClosure, resource: applicationId },
        },
    }
}

export function getExpectedOnboardingScreen(): ExpectedScreen {
    return {
        topGroup: getExpectedTopGroup(),
        body: [getExpectedTitleLabelMlc(), getExpectedIntroTextBlockOrg(), getExpectedStepsTableAccordionOrg()],
        centeredBody: [],
        bottomGroup: [getExpectedCreateApplicationButton()],
    }
}

export function getExpectedRestrictionScreen(restriction: StubInfoMessageMlcRestriction): ExpectedScreen {
    const textKeyRecord = {
        fopAlreadyClosed: 'home.restriction.body.stubInfoMessageMlc.fopAlreadyClosed.text',
        missingIdentityDocuments: 'home.restriction.body.stubInfoMessageMlc.missingIdentityDocuments.text',
        missingNfc: 'home.restriction.body.stubInfoMessageMlc.missingNfc.text',
    } as const

    const titleKeyRecord = {
        fopAlreadyClosed: 'home.restriction.body.stubInfoMessageMlc.fopAlreadyClosed.title',
        missingIdentityDocuments: 'home.restriction.body.stubInfoMessageMlc.missingIdentityDocuments.title',
        missingNfc: 'home.restriction.body.stubInfoMessageMlc.missingNfc.title',
    } as const

    return {
        topGroup: getExpectedTopGroup(),
        body: [
            getExpectedTitleLabelMlc(),
            getExpectedIntroTextBlockOrg(),
            {
                stubInfoMessageMlc: {
                    paddingMode: mediumPaddingMode,
                    title: localesFopClosure[titleKeyRecord[restriction]],
                    text: localesFopClosure[textKeyRecord[restriction]],
                    iconAtm: {
                        code: Icon.attentionBlackRoundSmall,
                        componentId: 'icon',
                        accessibilityDescription:
                            localesFopClosure['home.restriction.body.stubInfoMessageMlc.iconAtm.accessibilityDescription'],
                    },
                    componentId: 'stub_info_message',
                    parameters: [],
                },
            },
        ],
        centeredBody: [],
        bottomGroup: [],
    }
}

function getExpectedTableItem(label: string, value: string, componentId: string): TableBlockOrgV2Item {
    return {
        tableItemVerticalMlc: {
            paddingMode: nonePaddingMode,
            label,
            value,
            componentId,
            valueImages: [],
            valueIcons: [],
            valueParameters: [],
        },
    }
}

interface ExpectedTableBlockParams {
    chipName: string
    chipType: ChipStatusAtmType
    label: string
    fullName: string
    rnokpp: string
    description?: string
    attentionKey?: LocaleKey
    attentionParams?: Record<string, string | number>
}

export function getExpectedTableBlockOrgV2(params: ExpectedTableBlockParams): DSBodyItem {
    const { chipName, chipType, label, fullName, rnokpp, description, attentionKey, attentionParams } = params

    return {
        tableBlockOrgV2: {
            paddingMode: largePaddingMode,
            chipStatusAtm: { name: chipName, type: chipType, code: chipType, componentId: 'chip_status' },
            tableMainHeadingMlc: {
                paddingMode: nonePaddingMode,
                label,
                ...(description && { description }),
                componentId: 'table_main_heading',
                parameters: [],
            },
            items: [
                getExpectedTableItem(localesFopClosure['home.application.tableItemVerticalMlc.fullName'], fullName, 'table_item_vertical'),
                getExpectedTableItem(localesFopClosure['home.application.tableItemVerticalMlc.rnokpp'], rnokpp, 'table_item_vertical_2'),
            ],
            ...(attentionKey && { attentionIconMessageMlc: getExpectedAttentionIconMessageMlc(attentionKey, attentionParams) }),
            componentId: 'table_block',
        },
    }
}

function getExpectedOutlineButtonMlc(
    title: string,
    type: string,
    resource: string,
    subresource: string,
    componentId: string,
): OutlineButtonOrg['items'][number] {
    return {
        outlineButtonMlc: {
            paddingMode: nonePaddingMode,
            title,
            iconLeft: {
                code: Icon.filePdf,
                accessibilityDescription: localesFopClosure['home.application.outlineButtonMlc.iconLeft.accessibilityDescription'],
            },
            action: { type, resource, subresource },
            componentId,
        },
    }
}

export function getExpectedPdfOutlineButtonOrg(applicationId: string, applicationFileUrl?: string, extractFileUrl?: string): DSBodyItem {
    const items: OutlineButtonOrg['items'] = []

    if (applicationFileUrl) {
        items.push(
            getExpectedOutlineButtonMlc(
                localesFopClosure['home.application.outlineButtonMlc.title'],
                ActionTypes.PdfApplicationClosure,
                applicationFileUrl,
                `fop-closure-${applicationId}.pdf`,
                'outline_button_2',
            ),
        )
    }

    if (extractFileUrl) {
        items.push(
            getExpectedOutlineButtonMlc(
                localesFopClosure['home.application.outlineButtonMlc.extract.title'],
                ActionTypes.PdfResultApplicationClosure,
                extractFileUrl,
                `fop-closure-extract-${applicationId}.pdf`,
                'outline_button_3',
            ),
        )
    }

    return {
        outlineButtonOrg: {
            paddingMode: mediumPaddingMode,
            items,
            componentId: 'outline_button',
        },
    }
}

export function getExpectedContactsTitleCentralizedMlc(): DSBodyItem {
    return {
        titleCentralizedMlc: {
            paddingMode: mediumPaddingMode,
            label: localesFopClosure['contacts.body.titleCentralizedMlc.label'],
            componentId: 'title_centralized',
        },
    }
}

export function getExpectedContactsInputBlockOrg(phoneNumber?: string, email?: string): DSBodyItem {
    return {
        inputBlockOrg: {
            paddingMode: largePaddingMode,
            items: [
                {
                    inputPhoneCodeOrgV2: {
                        paddingMode: nonePaddingMode,
                        label: localesFopClosure['contacts.body.inputPhoneCodeOrgV2.label'],
                        mandatory: true,
                        inputCode: InputCodes.Phone,
                        inputPhoneMlcV2: { value: phoneNumber, componentId: 'input_phone', validation: [] },
                        codeValueId: 'ua',
                        codes: PublicServiceUtils.getInputPhoneCodeItems(['ua']),
                        componentId: 'input_phone_code',
                    },
                },
                {
                    inputTextMlcV2: {
                        paddingMode: { top: PaddingModeType.medium, side: PaddingModeType.none },
                        label: localesFopClosure['contacts.body.inputTextMlcV2.label'],
                        inputCode: InputCodes.Email,
                        value: email,
                        placeholder: 'diianadiia@gmail.com',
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

export function getExpectedContactsBottomGroup(applicationId: string): DSBottomGroupItem[] {
    return [
        {
            btnPrimaryDefaultAtm: {
                label: localesFopClosure['contacts.bottomGroup.btnPrimaryDefaultAtm.label'],
                componentId: 'btn_primary_default',
                actions: [],
                action: { type: ActionTypes.ApplicationClosureSaveContacts, resource: applicationId },
            },
        },
    ]
}

export function getExpectedContactsScreen(applicationId: string, phoneNumber?: string, email?: string): ExpectedScreen {
    return {
        topGroup: getExpectedClosedTopGroup(),
        body: [getExpectedContactsTitleCentralizedMlc(), getExpectedContactsInputBlockOrg(phoneNumber, email)],
        centeredBody: [],
        bottomGroup: getExpectedContactsBottomGroup(applicationId),
    }
}

export function getExpectedTitleCentralizedMlc(): DSBodyItem {
    return {
        titleCentralizedMlc: {
            paddingMode: mediumPaddingMode,
            label: localesFopClosure['confirmation.body.titleCentralizedMlc.label'],
            componentId: 'title_centralized',
        },
    }
}

export function getExpectedPersonalDataBlock(fullName: string, rnokpp: string): DSBodyItem {
    return {
        tableBlockOrgV2: {
            paddingMode: largePaddingMode,
            tableMainHeadingMlc: {
                paddingMode: nonePaddingMode,
                label: localesFopClosure['confirmation.body.personalDataBlock.label'],
                componentId: 'table_main_heading',
                parameters: [],
            },
            attentionIconMessageMlc: getExpectedAttentionIconMessageMlc('confirmation.body.personalDataBlock.attentionIconMessageMlc.text'),
            items: [
                getExpectedTableItem(localesFopClosure['confirmation.body.personalDataBlock.fullName'], fullName, 'table_item_vertical'),
                getExpectedTableItem(localesFopClosure['confirmation.body.personalDataBlock.rnokpp'], rnokpp, 'table_item_vertical_2'),
            ],
            componentId: 'table_block',
        },
    }
}

export function getExpectedContactsBlock(phoneNumber: string, email: string): DSBodyItem {
    return {
        tableBlockOrgV2: {
            paddingMode: mediumPaddingMode,
            tableMainHeadingMlc: {
                paddingMode: nonePaddingMode,
                label: localesFopClosure['confirmation.body.contactsBlock.label'],
                componentId: 'table_main_heading_2',
                parameters: [],
            },
            items: [
                getExpectedTableItem(
                    localesFopClosure['confirmation.body.contactsBlock.phoneNumber'],
                    phoneNumber,
                    'table_item_vertical_3',
                ),
                getExpectedTableItem(localesFopClosure['confirmation.body.contactsBlock.email'], email, 'table_item_vertical_4'),
            ],
            componentId: 'table_block_2',
        },
    }
}

export function getExpectedConfirmationBottomGroup(): DSBottomGroupItem[] {
    return [
        {
            btnPrimaryDefaultAtm: {
                label: localesFopClosure['confirmation.bottomGroup.btnPrimaryDefaultAtm.label'],
                componentId: 'btn_primary_default',
                actions: [],
                action: { type: ActionTypes.Sign },
            },
        },
        {
            btnPlainAtm: {
                label: localesFopClosure['confirmation.bottomGroup.btnPlainAtm.label'],
                componentId: 'btn_plain',
                action: { type: ActionTypes.CancelApplicationClosure },
            },
        },
    ]
}

export function getExpectedFinalScreenBlock(): DSBodyItem {
    return {
        finalScreenBlockMlc: {
            paddingMode: nonePaddingMode,
            title: localesFopClosure['finalScreen.centeredBody.finalScreenBlockMlc.title'],
            subtitle: localesFopClosure['finalScreen.centeredBody.finalScreenBlockMlc.subtitle'],
            extraLargeIconAtm: {
                code: Icon.timeBlackSquare,
                componentId: 'extra_large_icon',
                accessibilityDescription:
                    localesFopClosure['finalScreen.centeredBody.finalScreenBlockMlc.extraLargeIconAtm.accessibilityDescription'],
            },
            componentId: 'final_screen_block',
        },
    }
}

export function getExpectedFinalScreenBottomGroup(): DSBottomGroupItem[] {
    return [
        {
            btnPrimaryDefaultAtm: {
                label: localesFopClosure['finalScreen.bottomGroup.btnPrimaryDefaultAtm.label'],
                componentId: 'btn_primary_default',
                actions: [],
                action: { type: 'home_fop_closure' },
            },
        },
    ]
}

export function getExpectedCancellationBlock(): DSBodyItem {
    return {
        finalScreenBlockMlc: {
            paddingMode: nonePaddingMode,
            title: localesFopClosure['cancellation.centeredBody.finalScreenBlockMlc.title'],
            subtitle: localesFopClosure['cancellation.centeredBody.finalScreenBlockMlc.subtitle'],
            extraLargeIconAtm: {
                code: Icon.doneBlackSquare,
                componentId: 'extra_large_icon',
                accessibilityDescription:
                    localesFopClosure['cancellation.centeredBody.finalScreenBlockMlc.extraLargeIconAtm.accessibilityDescription'],
            },
            componentId: 'final_screen_block',
        },
    }
}

export function getExpectedCancellationBottomGroup(): DSBottomGroupItem[] {
    return [
        {
            btnPrimaryDefaultAtm: {
                label: localesFopClosure['cancellation.bottomGroup.btnPrimaryDefaultAtm.label'],
                componentId: 'btn_primary_default',
                actions: [],
                action: { type: 'home_fop_closure' },
            },
        },
    ]
}

import { Icon, PaddingModeType } from '@diia-inhouse/design-system'

import { ProcessCode, ProcessCodes } from '#services/fopClosure/fopClosure.types.js'
import {
    EdrRegistryRestrictions,
    IdentityDocumentRestrictions,
    ServiceRestriction,
    ServiceRestrictions,
    TaxpayerCardRegistryRestrictions,
} from '#services/fopClosure/restriction.types.js'

import { FopClosureSharedHomeTopGroupView } from '#views/fopClosure/shared/homeTopGroup/view.js'
import { FopClosureSharedIntroTextBlockOrgView } from '#views/fopClosure/shared/introTextBlockOrg/view.js'
import { FopClosureSharedTitleLabelMlcView } from '#views/fopClosure/shared/titleLabelMlc/view.js'
import { SharedProcessCodeView } from '#views/shared/processCode/view.js'
import { ViewScreen } from '#views/shared/screen/types.js'
import { LocaleKey, LocalesFopClosure, WrappedStubInfoMessageMlc, WrappedTextBlockOrg, WrappedTitleLabelMlc } from '#views/types.js'

import { ProcessCodeRestriction, StubInfoMessageMlcRestriction, ViewParams } from './types.js'

export class FopClosureHomeRestrictionView {
    private readonly restrictionToProcessCodeRecord: Record<ProcessCodeRestriction, ProcessCode> = {
        [TaxpayerCardRegistryRestrictions.MissingTaxpayerCard]: ProcessCodes.RnokppNotVerified,
        [IdentityDocumentRestrictions.DemographicRegistryUnavailable]: ProcessCodes.DemographicRegistryUnavailable,
        [EdrRegistryRestrictions.EdrRegistryUnavailable]: ProcessCodes.EdrRegistryUnavailable,
        [EdrRegistryRestrictions.EdrSubjectNotFound]: ProcessCodes.EdrSubjectNotFound,
    }

    private readonly restrictionToTextKeyRecord: Record<StubInfoMessageMlcRestriction, LocaleKey> = {
        [ServiceRestrictions.FopAlreadyClosed]: 'home.restriction.body.stubInfoMessageMlc.fopAlreadyClosed.text',
        [ServiceRestrictions.MissingIdentityDocuments]: 'home.restriction.body.stubInfoMessageMlc.missingIdentityDocuments.text',
        [ServiceRestrictions.MissingNfc]: 'home.restriction.body.stubInfoMessageMlc.missingNfc.text',
    }

    private readonly restrictionToTitleKeyRecord: Record<StubInfoMessageMlcRestriction, LocaleKey> = {
        [ServiceRestrictions.FopAlreadyClosed]: 'home.restriction.body.stubInfoMessageMlc.fopAlreadyClosed.title',
        [ServiceRestrictions.MissingIdentityDocuments]: 'home.restriction.body.stubInfoMessageMlc.missingIdentityDocuments.title',
        [ServiceRestrictions.MissingNfc]: 'home.restriction.body.stubInfoMessageMlc.missingNfc.title',
    }

    constructor(
        private readonly localesFopClosure: LocalesFopClosure,

        private readonly sharedProcessCodeView: SharedProcessCodeView,
        private readonly fopClosureSharedHomeTopGroupView: FopClosureSharedHomeTopGroupView,
        private readonly fopClosureSharedTitleLabelMlcView: FopClosureSharedTitleLabelMlcView,
        private readonly fopClosureSharedIntroTextBlockOrgView: FopClosureSharedIntroTextBlockOrgView,
    ) {}

    toScreen({ restriction }: ViewParams): ViewScreen {
        if (this.isProcessCodeRestriction(restriction)) {
            return this.sharedProcessCodeView.toScreen({ processCode: this.restrictionToProcessCodeRecord[restriction] })
        }

        return {
            topGroup: this.fopClosureSharedHomeTopGroupView.toScreen(),
            body: this.getBody(restriction),
            centeredBody: [],
            bottomGroup: [],
        }
    }

    private isProcessCodeRestriction(restriction: ServiceRestriction): restriction is ProcessCodeRestriction {
        return restriction in this.restrictionToProcessCodeRecord
    }

    private getBody(restriction: StubInfoMessageMlcRestriction): [WrappedTitleLabelMlc, WrappedTextBlockOrg, WrappedStubInfoMessageMlc] {
        return [
            this.fopClosureSharedTitleLabelMlcView.toWrappedScreen(),
            this.fopClosureSharedIntroTextBlockOrgView.toWrappedScreen(),
            {
                stubInfoMessageMlc: {
                    paddingMode: { top: PaddingModeType.medium, side: PaddingModeType.medium },
                    title: this.localesFopClosure(this.restrictionToTitleKeyRecord[restriction]),
                    text: this.localesFopClosure(this.restrictionToTextKeyRecord[restriction]),
                    iconAtm: {
                        code: Icon.attentionBlackRoundSmall,
                        componentId: 'icon',
                        accessibilityDescription: this.localesFopClosure(
                            'home.restriction.body.stubInfoMessageMlc.iconAtm.accessibilityDescription',
                        ),
                    },
                    componentId: 'stub_info_message',
                    parameters: [],
                },
            },
        ]
    }
}

import {
    BtnPlainAtm,
    BtnPrimaryDefaultAtm,
    FinalScreenBlockMlc,
    InputBlockOrg,
    OutlineButtonOrg,
    StubInfoMessageMlc,
    TableAccordionOrg,
    TableBlockOrgV2,
    TextBlockOrg,
    TitleCentralizedMlc,
    TitleLabelMlc,
} from '@diia-inhouse/design-system'
import { TranslationFunction } from '@diia-inhouse/i18n'

import localesCommon from '#locales/uk/common.json' with { type: 'json' }
import localesFopClosure from '#locales/uk/fopClosure.json' with { type: 'json' }

export type LocalesCommon = TranslationFunction<typeof localesCommon>

export type LocalesFopClosure = TranslationFunction<typeof localesFopClosure>

export type LocaleKey = Parameters<LocalesFopClosure>[0]

export type LocaleOptions = Parameters<LocalesFopClosure>[1]

export type WrappedFinalScreenBlockMlc = { finalScreenBlockMlc: FinalScreenBlockMlc }

export type WrappedTitleLabelMlc = { titleLabelMlc: TitleLabelMlc }

export type WrappedTitleCentralizedMlc = { titleCentralizedMlc: TitleCentralizedMlc }

export type WrappedTextBlockOrg = { textBlockOrg: TextBlockOrg }

export type WrappedStubInfoMessageMlc = { stubInfoMessageMlc: StubInfoMessageMlc }

export type WrappedTableAccordionOrg = { tableAccordionOrg: TableAccordionOrg }

export type WrappedTableBlockOrgV2 = { tableBlockOrgV2: TableBlockOrgV2 }

export type WrappedOutlineButtonOrg = { outlineButtonOrg: OutlineButtonOrg }

export type WrappedInputBlockOrg = { inputBlockOrg: InputBlockOrg }

export type WrappedBtnPrimaryDefaultAtm = { btnPrimaryDefaultAtm: BtnPrimaryDefaultAtm }

export type WrappedBtnPlainAtm = { btnPlainAtm: BtnPlainAtm }

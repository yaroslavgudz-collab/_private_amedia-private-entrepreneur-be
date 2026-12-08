import { TranslationFunction } from '@diia-inhouse/i18n'
import { PdfDSBodyItem } from '@diia-inhouse/super-gen-client'

import localesApplicationPdf from '#locales/uk/pdf/fopClosureApplicationPdf.json' with { type: 'json' }

export type LocalesApplicationPdf = TranslationFunction<typeof localesApplicationPdf>

export type LocalesApplicationPdfKey = Parameters<LocalesApplicationPdf>[0]

export interface ApplicationPdfParams {
    lastName: string
    firstName: string
    middleName?: string
    rnokpp: string
    phoneNumber: string
    email: string
}

export interface ApplicationPdfScreen {
    body: PdfDSBodyItem[]
}

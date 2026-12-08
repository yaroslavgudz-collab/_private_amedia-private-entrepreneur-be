import { DateTime } from 'luxon'

import { Logo, LogosPlacement, PdfDSBodyItem, PdfSectionOrgItems } from '@diia-inhouse/super-gen-client'
import type { Utils } from '@diia-inhouse/utils'

import { ApplicationPdfParams, ApplicationPdfScreen, LocalesApplicationPdf, LocalesApplicationPdfKey } from './applicationPdf.types.js'

export default class FopClosureApplicationPdfService {
    private readonly dateFormat = 'dd.MM.yyyy'

    private readonly timeZone = 'Europe/Kyiv'

    constructor(
        private readonly utils: Utils,
        private readonly localesApplicationPdf: LocalesApplicationPdf,
    ) {}

    toScreen(params: ApplicationPdfParams): ApplicationPdfScreen {
        return {
            body: [
                {
                    pdfHeaderMlc: {
                        logos: [Logo.trident, Logo.diia],
                        title: this.localesApplicationPdf('body.pdfHeaderMlc.title'),
                        subtitles: [this.localesApplicationPdf('body.pdfHeaderMlc.subtitle')],
                        additionalTexts: [],
                        logosPlacement: LogosPlacement.above,
                    },
                },
                this.getSection('body.pdfSectionOrg.pdfSubsectionTitleMlc.subsectionTitle.application', this.getApplicationItems()),
                this.getSection('body.pdfSectionOrg.pdfSubsectionTitleMlc.subsectionTitle.entrepreneur', this.getEntrepreneurItems(params)),
                this.getContactsSection(params),
            ],
        }
    }

    private getApplicationItems(): PdfSectionOrgItems[] {
        const date = DateTime.now().setZone(this.timeZone).toFormat(this.dateFormat)

        return [this.getRow('body.pdfSectionOrg.pdfRowItemsHorizontalMlc.label.signedAt', date)]
    }

    private getEntrepreneurItems({ lastName, firstName, middleName, rnokpp }: ApplicationPdfParams): PdfSectionOrgItems[] {
        const fullName = this.utils.application.getFullName(lastName, firstName, middleName)

        return [
            this.getRow('body.pdfSectionOrg.pdfRowItemsHorizontalMlc.label.fullName', fullName),
            this.getRow('body.pdfSectionOrg.pdfRowItemsHorizontalMlc.label.rnokpp', rnokpp),
        ]
    }

    private getContactsSection({ email, phoneNumber }: ApplicationPdfParams): PdfDSBodyItem {
        return this.getSection('body.pdfSectionOrg.pdfSubsectionTitleMlc.subsectionTitle.contacts', [
            this.getRow('body.pdfSectionOrg.pdfRowItemsHorizontalMlc.label.email', email),
            this.getRow('body.pdfSectionOrg.pdfRowItemsHorizontalMlc.label.phoneNumber', phoneNumber),
        ])
    }

    private getSection(subsectionTitleKey: LocalesApplicationPdfKey, items: PdfSectionOrgItems[]): PdfDSBodyItem {
        return {
            pdfSectionOrg: {
                items: [{ pdfSubsectionTitleMlc: { subsectionTitle: this.localesApplicationPdf(subsectionTitleKey) } }, ...items],
            },
        }
    }

    private getRow(labelKey: LocalesApplicationPdfKey, value: string): PdfSectionOrgItems {
        return { pdfRowItemsHorizontalMlc: { label: this.localesApplicationPdf(labelKey), value } }
    }
}

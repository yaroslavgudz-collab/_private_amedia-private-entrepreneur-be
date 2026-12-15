export const DocumentTypes = {
    TaxpayerCard: 'taxpayer-card',
} as const

export type DocumentType = (typeof DocumentTypes)[keyof typeof DocumentTypes]

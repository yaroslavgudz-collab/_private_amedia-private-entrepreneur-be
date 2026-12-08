export const AuthSchemaCodes = {
    DiiaIdSigning: 'diia-id-signing',
    DiiaIdCreation: 'diia-id-creation',
} as const

export type AuthSchemaCode = (typeof AuthSchemaCodes)[keyof typeof AuthSchemaCodes]

export const AuthMethods = {
    Nfc: 'nfc',
} as const

export type AuthMethod = (typeof AuthMethods)[keyof typeof AuthMethods]

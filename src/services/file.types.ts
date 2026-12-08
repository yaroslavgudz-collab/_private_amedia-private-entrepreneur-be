import { MimeType } from '@diia-inhouse/types'

export type Base64 = string

export interface UploadFileParams {
    fileContent: Base64
    fileName: string
    contentType: MimeType
    encrypt?: boolean
    expiresInSeconds?: number
}

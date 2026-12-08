import { FileClient, UploadFileRes } from '@diia-inhouse/file-service-client'
import { HttpStatusCode, Logger } from '@diia-inhouse/types'
import { type Utils } from '@diia-inhouse/utils'

import { Base64, UploadFileParams } from '#services/file.types.js'

export default class FileService {
    constructor(
        private readonly fileClient: FileClient,
        private readonly logger: Logger,
        private readonly utils: Utils,
    ) {}

    async getPresignedUrl(id: string): Promise<string | undefined> {
        const { url } = await this.fileClient.getPresignedUrlV2({ id })

        return url
    }

    async uploadFile(params: UploadFileParams): Promise<UploadFileRes> {
        const { fileContent, fileName, contentType, encrypt, expiresInSeconds } = params

        const result = await this.fileClient.uploadPrivateFile({
            data: Buffer.from(fileContent, 'base64'),
            fileName: `${this.utils.random.generateUUID()}-${fileName}`,
            contentType,
            encrypt,
            expiresInSeconds,
        })

        this.logger.info('File uploaded', { fileId: result.id, fileName })

        return result
    }

    async downloadFile(id: string): Promise<Base64> {
        const { content } = await this.fileClient.downloadFileV3({ id })

        return content.toString('base64')
    }

    async deleteFile(id: string): Promise<void> {
        try {
            await this.fileClient.deleteStorageFile({ id })
        } catch (err) {
            if (this.isNotFoundError(err)) {
                return
            }

            this.logger.error('Failed to delete storage file', { fileId: id, err })

            throw err
        }
    }

    private isNotFoundError(err: unknown): boolean {
        return this.utils.application.handleError(err, (apiError) => {
            const notFoundHttpStatusCode: number = HttpStatusCode.NOT_FOUND

            return apiError.getCode() === notFoundHttpStatusCode
        })
    }
}

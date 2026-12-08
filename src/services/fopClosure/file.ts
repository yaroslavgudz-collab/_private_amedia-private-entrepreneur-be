import { Logger, MimeType } from '@diia-inhouse/types'

import FileService from '#services/file.js'
import SupergenService from '#services/supergen.js'

import { AppConfig } from '#configs/config.types.js'

import FopClosureApplicationPdfService from './applicationPdf.js'
import { ApplicationPdfParams } from './applicationPdf.types.js'

export default class FopClosureFileService {
    constructor(
        private readonly config: AppConfig,
        private readonly logger: Logger,
        private readonly supergenService: SupergenService,
        private readonly fileService: FileService,
        private readonly fopClosureApplicationPdfService: FopClosureApplicationPdfService,
    ) {}

    async createApplicationPdf(applicationId: string, data: ApplicationPdfParams): Promise<string> {
        const { lastName, firstName, middleName, rnokpp, phoneNumber, email } = data
        const screen = this.fopClosureApplicationPdfService.toScreen({ lastName, firstName, middleName, rnokpp, phoneNumber, email })
        const fileContent = await this.supergenService.createPdf(screen)

        const { id: fileId } = await this.fileService.uploadFile({
            fileContent,
            fileName: this.getApplicationFileName(applicationId),
            contentType: MimeType.PDF,
            encrypt: true,
            expiresInSeconds: this.config.fopClosure.application.fileTtlS,
        })

        return fileId
    }

    async uploadExtractPdf(applicationId: string, fileContent: string): Promise<string> {
        const { id: fileId } = await this.fileService.uploadFile({
            fileContent,
            fileName: this.getExtractFileName(applicationId),
            contentType: MimeType.PDF,
            encrypt: true,
            expiresInSeconds: this.config.fopClosure.application.fileTtlS,
        })

        return fileId
    }

    getApplicationFileName(applicationId: string): string {
        return `${this.config.fopClosure.application.applicationFileName}-${applicationId}.pdf`
    }

    getOperationDataFileName(applicationId: string): string {
        return `${this.config.fopClosure.application.applicationFileName}-${applicationId}.json`
    }

    getExtractFileName(applicationId: string): string {
        return `${this.config.fopClosure.application.extractFileName}-${applicationId}.pdf`
    }

    async deleteFileSafe(fileId: string): Promise<void> {
        try {
            await this.fileService.deleteFile(fileId)
        } catch (err) {
            this.logger.error('Failed to delete the file', { err, fileId })
        }
    }
}

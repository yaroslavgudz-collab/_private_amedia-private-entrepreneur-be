import { InternalServerError } from '@diia-inhouse/errors'

import EdrProvider from '#providers/edr/index.js'

import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'

import FopClosureFileService from './file.js'

export default class FopClosureExtractService {
    constructor(
        private readonly edrProvider: EdrProvider,
        private readonly fopClosureApplicationRepository: FopClosureApplicationRepository,
        private readonly fopClosureFileService: FopClosureFileService,
    ) {}

    async getExtract(code: number, timeoutMs: number): Promise<string> {
        const fileContent = await this.edrProvider.getSubjectAutoStopExtract(code, timeoutMs)
        if (!fileContent) {
            throw new InternalServerError('EDR extract is not ready')
        }

        return fileContent
    }

    async attachExtract(applicationId: string, fileContent: string): Promise<string | undefined> {
        const extractFileId = await this.fopClosureFileService.uploadExtractPdf(applicationId, fileContent)

        const application = await this.fopClosureApplicationRepository.setExtractFileId(applicationId, extractFileId)
        if (application) {
            return extractFileId
        }

        const currentApplication = await this.fopClosureApplicationRepository.findOneByApplicationId(applicationId)
        const attachedExtractFileId = currentApplication?.extractFileId
        if (attachedExtractFileId !== extractFileId) {
            await this.fopClosureFileService.deleteFileSafe(extractFileId)
        }

        return attachedExtractFileId
    }
}

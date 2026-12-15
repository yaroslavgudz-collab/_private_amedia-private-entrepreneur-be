import { FopClosureApplicationClosableStatus } from '#models/fopClosureApplication.types.js'

import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'

import FopClosureDataService from './data.js'
import FopClosureFileService from './file.js'

export default class FopClosureClosingService {
    constructor(
        private readonly fopClosureApplicationRepository: FopClosureApplicationRepository,
        private readonly fopClosureDataService: FopClosureDataService,
        private readonly fopClosureFileService: FopClosureFileService,
    ) {}

    async closeApplication(applicationId: string, expectedStatus: FopClosureApplicationClosableStatus): Promise<void> {
        const closedApplication = await this.fopClosureApplicationRepository.markAsClosed(applicationId, expectedStatus)
        if (!closedApplication) {
            return
        }

        const { applicationFileId, extractFileId, dataId } = closedApplication

        if (applicationFileId) {
            await this.fopClosureFileService.deleteFileSafe(applicationFileId)
        }

        if (extractFileId) {
            await this.fopClosureFileService.deleteFileSafe(extractFileId)
        }

        if (dataId) {
            await this.fopClosureDataService.removeDataSafe(dataId)
        }
    }
}

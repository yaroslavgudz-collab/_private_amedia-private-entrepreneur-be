import { FopClosureApplicationDraftStatuses } from '#models/fopClosureApplication.types.js'

import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'

import { GetApplicationContactsResult, SaveApplicationContactsParams, SaveApplicationContactsResult } from './contacts.types.js'
import FopClosureDataService from './data.js'
import FopClosureFileService from './file.js'
import { NextSteps, ProcessCodes } from './fopClosure.types.js'

export default class FopClosureContactsService {
    constructor(
        private readonly fopClosureApplicationRepository: FopClosureApplicationRepository,
        private readonly fopClosureApplicationDataRepository: FopClosureApplicationDataRepository,
        private readonly fopClosureDataService: FopClosureDataService,
        private readonly fopClosureFileService: FopClosureFileService,
    ) {}

    async getContacts(userIdentifier: string, applicationId: string): Promise<GetApplicationContactsResult> {
        const draftCheck = await this.fopClosureDataService.getDraftWithData({
            userIdentifier,
            applicationId,
            expectedStatuses: FopClosureApplicationDraftStatuses,
        })

        if (draftCheck.isStatusChanged) {
            return { isStatusChanged: true, processCode: ProcessCodes.ApplicationStatusChanged }
        }

        const { phoneNumber, email } = draftCheck.data

        return { isStatusChanged: false, applicationId, phoneNumber, email }
    }

    async saveContacts(userIdentifier: string, params: SaveApplicationContactsParams): Promise<SaveApplicationContactsResult> {
        const { applicationId, phoneNumber, email } = params

        const draftCheck = await this.fopClosureDataService.getDraftWithData({
            userIdentifier,
            applicationId,
            expectedStatuses: FopClosureApplicationDraftStatuses,
        })

        if (draftCheck.isStatusChanged) {
            return { processCode: ProcessCodes.ApplicationStatusChanged }
        }

        const { application, dataId, data } = draftCheck
        const { hashedFiles, ...dataWithoutHashes } = data
        const updatedData = { ...dataWithoutHashes, phoneNumber: `+${phoneNumber}`, email }

        const applicationFileId = await this.fopClosureFileService.createApplicationPdf(applicationId, updatedData)

        await this.fopClosureApplicationDataRepository.update(dataId, updatedData)

        const previousApplication = await this.fopClosureApplicationRepository.markAsSignatureAwaiting(
            userIdentifier,
            applicationId,
            application.status,
            applicationFileId,
        )
        if (!previousApplication) {
            await this.fopClosureFileService.deleteFileSafe(applicationFileId)

            return { processCode: ProcessCodes.ApplicationStatusChanged }
        }

        if (previousApplication.applicationFileId) {
            await this.fopClosureFileService.deleteFileSafe(previousApplication.applicationFileId)
        }

        return { nextStep: NextSteps.ApplicationClosureData }
    }
}

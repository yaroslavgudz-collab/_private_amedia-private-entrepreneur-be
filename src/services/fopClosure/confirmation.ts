import type { Utils } from '@diia-inhouse/utils'

import { FopClosureApplicationStatuses } from '#models/fopClosureApplication.types.js'

import { ApplicationConfirmationResult } from './confirmation.types.js'
import FopClosureDataService from './data.js'
import { ProcessCodes } from './fopClosure.types.js'

export default class FopClosureConfirmationService {
    private readonly expectedStatuses = [FopClosureApplicationStatuses.SignatureAwaiting]

    constructor(
        private readonly utils: Utils,
        private readonly fopClosureDataService: FopClosureDataService,
    ) {}

    async getConfirmationData(userIdentifier: string, applicationId: string): Promise<ApplicationConfirmationResult> {
        const draftCheck = await this.fopClosureDataService.getDraftWithData({
            userIdentifier,
            applicationId,
            expectedStatuses: this.expectedStatuses,
        })

        if (draftCheck.isStatusChanged) {
            return { isStatusChanged: true, processCode: ProcessCodes.ApplicationStatusChanged }
        }

        const { lastName, firstName, middleName, rnokpp, phoneNumber, email } = draftCheck.data

        return {
            isStatusChanged: false,
            fullName: this.utils.application.getFullName(lastName, firstName, middleName),
            rnokpp,
            phoneNumber,
            email,
        }
    }
}

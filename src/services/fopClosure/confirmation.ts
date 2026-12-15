import { UserTokenData } from '@diia-inhouse/types'
import type { Utils } from '@diia-inhouse/utils'

import { FopClosureApplicationStatuses } from '#models/fopClosureApplication.types.js'

import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'

import { ApplicationConfirmationResult } from './confirmation.types.js'
import FopClosureDataService from './data.js'
import { ProcessCodes } from './fopClosure.types.js'
import FopClosureRegistrationActionService from './registrationAction.js'
import FopClosureRestrictionService from './restriction.js'
import { ApplicantRestrictionProcessCodes } from './restriction.types.js'

export default class FopClosureConfirmationService {
    private readonly expectedStatuses = [FopClosureApplicationStatuses.SignatureAwaiting]

    constructor(
        private readonly utils: Utils,
        private readonly fopClosureApplicationRepository: FopClosureApplicationRepository,
        private readonly fopClosureDataService: FopClosureDataService,
        private readonly fopClosureRestrictionService: FopClosureRestrictionService,
        private readonly fopClosureRegistrationActionService: FopClosureRegistrationActionService,
    ) {}

    async getConfirmationData(user: UserTokenData, applicationId: string): Promise<ApplicationConfirmationResult> {
        const { identifier: userIdentifier } = user

        const draftCheck = await this.fopClosureDataService.getDraftWithData({
            userIdentifier,
            applicationId,
            expectedStatuses: this.expectedStatuses,
        })

        if (draftCheck.isStatusChanged) {
            return { isRefused: true, processCode: ProcessCodes.ApplicationStatusChanged }
        }

        const applicantRestriction = await this.fopClosureRestrictionService.checkApplicantRestriction(user)
        if (applicantRestriction) {
            return { isRefused: true, processCode: ApplicantRestrictionProcessCodes[applicantRestriction] }
        }

        const { lastName, firstName, middleName, rnokpp, phoneNumber, email } = draftCheck.data

        const registrationActionCheck = await this.fopClosureRegistrationActionService.checkRegistrationAction(rnokpp)
        if (!registrationActionCheck.isAllowed) {
            return { isRefused: true, processCode: registrationActionCheck.processCode }
        }

        const updatedApplication = await this.fopClosureApplicationRepository.setDraftRfId(
            userIdentifier,
            applicationId,
            registrationActionCheck.rfId,
        )
        if (!updatedApplication) {
            return { isRefused: true, processCode: ProcessCodes.ApplicationStatusChanged }
        }

        return {
            isRefused: false,
            fullName: this.utils.application.getFullName(lastName, firstName, middleName),
            rnokpp,
            phoneNumber,
            email,
        }
    }
}

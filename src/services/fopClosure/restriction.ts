import { HttpStatusCode, Logger, UserTokenData } from '@diia-inhouse/types'

import AuthService from '#services/auth.js'
import { AuthMethods, AuthSchemaCodes } from '#services/auth.types.js'
import DiiaSignatureService from '#services/diiaSignature.js'
import DocumentsService from '#services/documents.js'
import { IdentityDocumentsToProcess } from '#services/documents.types.js'
import UserDocumentsService from '#services/userDocuments.js'

import EdrProvider from '#providers/edr/index.js'
import { EdrSubjectStates, SearchSubjectsResult } from '#providers/edr/types.js'

import {
    ApplicantRestriction,
    EdrRegistryRestriction,
    IdentityDocumentRestriction,
    ServiceRestriction,
    ServiceRestrictions,
} from './restriction.types.js'

export default class FopClosureRestrictionService {
    private readonly registeredSubjectState: number = EdrSubjectStates.Registered

    private readonly registryUnavailableStatus: number = HttpStatusCode.INTERNAL_SERVER_ERROR

    constructor(
        private readonly logger: Logger,
        private readonly userDocumentsService: UserDocumentsService,
        private readonly documentsService: DocumentsService,
        private readonly diiaSignatureService: DiiaSignatureService,
        private readonly authService: AuthService,
        private readonly edrProvider: EdrProvider,
    ) {}

    async checkServiceInfoRestriction(user: UserTokenData, nfc?: boolean): Promise<ServiceRestriction | undefined> {
        const { identifier: userIdentifier, itn, mobileUid } = user

        const applicantRestriction = await this.checkApplicantRestriction(user)
        if (applicantRestriction) {
            return applicantRestriction
        }

        if (await this.isNfcRequired(userIdentifier, mobileUid, nfc)) {
            return ServiceRestrictions.MissingNfc
        }

        return await this.checkEdrRegistryRestriction(itn)
    }

    async checkApplicantRestriction(user: UserTokenData): Promise<ApplicantRestriction | undefined> {
        if (!(await this.userDocumentsService.hasUserTaxpayerCard(user.identifier))) {
            return ServiceRestrictions.MissingTaxpayerCard
        }

        return await this.checkIdentityDocumentRestriction(user)
    }

    private async checkIdentityDocumentRestriction(user: UserTokenData): Promise<IdentityDocumentRestriction | undefined> {
        const identityDocuments = await this.getIdentityDocumentsSafe(user)

        if (!identityDocuments) {
            return ServiceRestrictions.DemographicRegistryUnavailable
        }

        if (identityDocuments.some(({ data }) => data.length > 0)) {
            return
        }

        if (identityDocuments.some(({ status }) => status >= this.registryUnavailableStatus)) {
            return ServiceRestrictions.DemographicRegistryUnavailable
        }

        return ServiceRestrictions.MissingIdentityDocuments
    }

    private async getIdentityDocumentsSafe(user: UserTokenData): Promise<IdentityDocumentsToProcess[] | undefined> {
        try {
            return await this.documentsService.getIdentityDocumentsToProcess(user)
        } catch (err) {
            this.logger.error('Failed to get identity documents', { err })

            return
        }
    }

    private async checkEdrRegistryRestriction(rnokpp: string): Promise<EdrRegistryRestriction | undefined> {
        const searchResult = await this.searchSubjectsSafe(rnokpp)
        if (!searchResult) {
            return ServiceRestrictions.EdrRegistryUnavailable
        }

        if (!searchResult.isFound) {
            return ServiceRestrictions.EdrSubjectNotFound
        }

        if (!searchResult.subjects.some(({ state }) => state === this.registeredSubjectState)) {
            return ServiceRestrictions.FopAlreadyClosed
        }
    }

    private async searchSubjectsSafe(rnokpp: string): Promise<SearchSubjectsResult | undefined> {
        try {
            return await this.edrProvider.searchSubjects(rnokpp)
        } catch (err) {
            this.logger.error('Failed to search the subject in EDR', { err })

            return
        }
    }

    private async isNfcRequired(userIdentifier: string, mobileUid: string, nfc?: boolean): Promise<boolean> {
        if (nfc === true) {
            return false
        }

        const hasDiiaId = await this.diiaSignatureService.hasActiveDiiaId(userIdentifier, mobileUid)
        const schemaCode = hasDiiaId ? AuthSchemaCodes.DiiaIdSigning : AuthSchemaCodes.DiiaIdCreation

        return await this.authService.hasAuthSchemaActiveMethod(schemaCode, AuthMethods.Nfc)
    }
}

import { Logger, UserTokenData } from '@diia-inhouse/types'

import AuthService from '#services/auth.js'
import { AuthMethods, AuthSchemaCodes } from '#services/auth.types.js'
import DiiaSignatureService from '#services/diiaSignature.js'
import UserDocumentsService from '#services/userDocuments.js'

import EdrProvider from '#providers/edr/index.js'
import { EdrSubjectStates, SearchSubjectsResult } from '#providers/edr/types.js'

import { EdrRegistryRestriction, ServiceRestriction, ServiceRestrictions, SigningRestriction } from './restriction.types.js'

export default class FopClosureRestrictionService {
    private readonly registeredSubjectState: number = EdrSubjectStates.Registered

    constructor(
        private readonly logger: Logger,
        private readonly userDocumentsService: UserDocumentsService,
        private readonly diiaSignatureService: DiiaSignatureService,
        private readonly authService: AuthService,
        private readonly edrProvider: EdrProvider,
    ) {}

    async checkServiceInfoRestriction(user: UserTokenData, nfc?: boolean): Promise<ServiceRestriction | undefined> {
        const { identifier: userIdentifier, itn, mobileUid } = user

        if (!(await this.userDocumentsService.hasUserTaxpayerCard(userIdentifier))) {
            return ServiceRestrictions.MissingTaxpayerCard
        }

        const edrRegistryRestriction = await this.checkEdrRegistryRestriction(itn)
        if (edrRegistryRestriction) {
            return edrRegistryRestriction
        }

        if (!(await this.userDocumentsService.hasUserIdentityDocument(userIdentifier))) {
            return ServiceRestrictions.MissingIdentityDocuments
        }

        if (await this.isNfcRequired(userIdentifier, mobileUid, nfc)) {
            return ServiceRestrictions.MissingNfc
        }
    }

    async checkSigningRestriction(user: UserTokenData, nfc?: boolean): Promise<SigningRestriction | undefined> {
        const { identifier: userIdentifier, mobileUid } = user

        if (!(await this.userDocumentsService.hasUserTaxpayerCard(userIdentifier))) {
            return ServiceRestrictions.MissingTaxpayerCard
        }

        if (!(await this.userDocumentsService.hasUserIdentityDocument(userIdentifier))) {
            return ServiceRestrictions.MissingIdentityDocuments
        }

        if (await this.isNfcRequired(userIdentifier, mobileUid, nfc)) {
            return ServiceRestrictions.MissingNfc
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

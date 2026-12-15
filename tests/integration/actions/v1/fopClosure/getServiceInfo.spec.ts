import { DateTime } from 'luxon'

import { clientCallOptions } from '@diia-inhouse/diia-app'

import { AuthServiceClient } from '@diia-inhouse/auth-service-client'
import { Types } from '@diia-inhouse/db'
import { ChipStatusAtmType, TableBlockOrgV2 } from '@diia-inhouse/design-system'
import { ExternalCommunicator } from '@diia-inhouse/diia-queue'
import { DiiaSignaturePrivateClient } from '@diia-inhouse/diia-signature-service-client'
import { DocumentsServiceClient } from '@diia-inhouse/documents-service-client'
import { AccessDeniedError, ApiError } from '@diia-inhouse/errors'
import { FileClient } from '@diia-inhouse/file-service-client'
import TestKit from '@diia-inhouse/test'
import { DocStatus, DurationMs, HttpStatusCode, UserSession } from '@diia-inhouse/types'
import { UserServiceClient } from '@diia-inhouse/user-service-client'
import { Utils } from '@diia-inhouse/utils'

import GetServiceInfoAction from '#actions/v1/fopClosure/getServiceInfo.js'
import { ActionResult } from '#actions/v1/fopClosure/getServiceInfo.types.js'

import { AuthMethods, AuthSchemaCodes } from '#services/auth.types.js'
import { ProcessCodes } from '#services/fopClosure/fopClosure.types.js'
import FopClosureRestrictionService from '#services/fopClosure/restriction.js'
import { ServiceRestrictions } from '#services/fopClosure/restriction.types.js'
import { DocumentTypes } from '#services/user.types.js'

import EdrProvider from '#providers/edr/index.js'
import { EdrSubject, EdrSubjectStates } from '#providers/edr/types.js'

import {
    FopClosureApplication,
    FopClosureApplicationReasonCodes,
    FopClosureApplicationStatuses,
} from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { getDocumentsToProcessResponse } from '#tests/mocks/documents.js'
import { dbUtils, findApplication } from '#tests/utils/dbUtils.js'
import {
    getExpectedContinueApplicationButton,
    getExpectedFopDetailsButton,
    getExpectedHomeCancelApplicationButton,
    getExpectedNewApplicationButton,
    getExpectedOnboardingScreen,
    getExpectedPdfOutlineButtonOrg,
    getExpectedRestrictionScreen,
    getExpectedSignApplicationButton,
    getExpectedTableBlockOrgV2,
    getExpectedTitleLabelMlc,
    getExpectedTopGroup,
} from '#tests/utils/designSystem/fopClosure.js'
import { getExpectedProcessCodeView } from '#tests/utils/designSystem/shared.js'
import { getApp } from '#tests/utils/getApp.js'

import { AppConfig } from '#configs/config.types.js'
import { ExternalEvents } from '#configs/queue.types.js'
import { PrivateEntrepreneurServicePublicClient } from '#generated/index.js'
import localesFopClosure from '#locales/uk/fopClosure.json' with { type: 'json' }
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'

interface SpreadDates {
    createdAt: Date
    submittedAt: Date
    statusDate: Date
}

const applicationDateFormat = 'd MMMM yyyy, HH:mm'
const applicationNotFoundMessage = 'Application not found'
const applicationFileId = 'application-pdf-file-id'
const applicationFileUrl = 'https://file-service.local/presigned/fop-closure.pdf'
const extractFileId = 'extract-pdf-file-id'
const extractFileUrl = 'https://file-service.local/presigned/fop-closure-extract.pdf'
const rejectionReason = 'rejection reason from the registry'
const code = 555
const extractContent = Buffer.from('extract').toString('base64')

const applicantData: ApplicationData = {
    lastName: 'Datalastname',
    firstName: 'Datafirstname',
    middleName: 'Datamiddlename',
    rnokpp: '0987654321',
    phoneNumber: '+380950050505',
    email: 'applicant@example.com',
}

type AttentionParams = Record<string, number>

function getEdrSubject(state: number): EdrSubject {
    return { id: state, state, code: '0000000000', name: 'ПЕТРЕНКО ІВАН ІВАНОВИЧ' }
}

const terminatedSubjectState = 3

function getTableBlock(result: ActionResult): TableBlockOrgV2 | undefined {
    return result.body.find((item) => item.tableBlockOrgV2)?.tableBlockOrgV2
}

function getSpreadDates(statusHoursAgo: number): SpreadDates {
    const statusDate = DateTime.now().minus({ hours: statusHoursAgo })

    return {
        createdAt: statusDate.minus({ hours: 2 }).toJSDate(),
        submittedAt: statusDate.minus({ hours: 1 }).toJSDate(),
        statusDate: statusDate.toJSDate(),
    }
}

function getFullName(session: UserSession): string {
    const { lName, fName, mName } = session.user

    return `${lName} ${fName} ${mName}`
}

describe(`Action ${GetServiceInfoAction.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let privateEntrepreneurServiceClient: PrivateEntrepreneurServicePublicClient
    let userServiceClient: UserServiceClient
    let documentsServiceClient: DocumentsServiceClient
    let diiaSignaturePrivateClient: DiiaSignaturePrivateClient
    let authServicePrivateClient: AuthServiceClient
    let fileClient: FileClient
    let fopClosureApplicationDataRepository: FopClosureApplicationDataRepository
    let edrProvider: EdrProvider
    let external: ExternalCommunicator
    let testKit: TestKit
    let utils: Utils
    let config: AppConfig

    beforeAll(async () => {
        app = await getApp()
        testKit = app.container.resolve('testKit')
        privateEntrepreneurServiceClient = app.container.resolve('privateEntrepreneurServiceClient')
        userServiceClient = app.container.resolve<UserServiceClient>('userServiceClient')
        documentsServiceClient = app.container.resolve<DocumentsServiceClient>('documentsServiceClient')
        diiaSignaturePrivateClient = app.container.resolve<DiiaSignaturePrivateClient>('diiaSignaturePrivateClient')
        authServicePrivateClient = app.container.resolve<AuthServiceClient>('authServicePrivateClient')
        fileClient = app.container.resolve<FileClient>('fileClient')
        fopClosureApplicationDataRepository = app.container.resolve<FopClosureApplicationDataRepository>(
            'fopClosureApplicationDataRepository',
        )
        edrProvider = app.container.resolve<EdrProvider>('edrProvider')
        external = app.container.resolve<ExternalCommunicator>('external')
        utils = app.container.resolve('utils')
        config = app.container.resolve<AppConfig>('config')
    })

    beforeEach(() => {
        vi.spyOn(documentsServiceClient, 'getDocumentsToProcess').mockResolvedValue(
            getDocumentsToProcessResponse({ internalPassport: [{}] }),
        )
    })

    afterEach(() => {
        vi.restoreAllMocks()
    })

    const mockEligibleUser = (): void => {
        vi.spyOn(userServiceClient, 'hasDocuments').mockResolvedValue({ hasDocuments: true, missingDocuments: [] })
        vi.spyOn(edrProvider, 'searchSubjects').mockResolvedValue({ isFound: true, subjects: [getEdrSubject(EdrSubjectStates.Registered)] })
    }

    const mockHasDiiaId = (hasDiiaIdIdentifierResult: boolean): void => {
        vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2').mockResolvedValueOnce({ hasDiiaIdIdentifierResult })
    }

    const mockNfcAuthMethod = (active: boolean): void => {
        vi.spyOn(authServicePrivateClient, 'hasAuthSchemaActiveMethod').mockResolvedValueOnce({ active })
    }

    const formatApplicationDate = (date: Date): string =>
        localesFopClosure['home.application.tableMainHeadingMlc.label'].replace(
            '{{date}}',
            utils.application.formatDate(date, applicationDateFormat),
        )

    const seedApplication = async (
        userIdentifier: string,
        overrides: Partial<FopClosureApplication> = {},
    ): Promise<FopClosureApplication> => {
        return await dbUtils(app).fopClosureApplication.seed.save({ userIdentifier, ...overrides })
    }

    const cleanup = async (applicationIds: string[]): Promise<void> => {
        await dbUtils(app).fopClosureApplication.cleanupBy('applicationId', applicationIds)
    }

    const seedAcceptedWithCode = async (
        userIdentifier: string,
        data: ApplicationData = { ...applicantData, code },
    ): Promise<{ application: FopClosureApplication; dataId: Types.ObjectId }> => {
        const dataId = await fopClosureApplicationDataRepository.create(data)
        const application = await seedApplication(userIdentifier, {
            status: FopClosureApplicationStatuses.Accepted,
            ...getSpreadDates(1),
            applicationFileId,
            dataId,
        })

        return { application, dataId }
    }

    describe('restrictions', () => {
        it(`should return ${ProcessCodes.RnokppNotVerified} processCode when user has no verified taxpayer card`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            vi.spyOn(userServiceClient, 'hasDocuments').mockResolvedValueOnce({ hasDocuments: false, missingDocuments: [] })
            const edrSpy = vi.spyOn(edrProvider, 'searchSubjects')
            const diiaIdSpy = vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2')

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: false }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.RnokppNotVerified))
            expect(userServiceClient.hasDocuments).toHaveBeenCalledWith({
                userIdentifier: session.user.identifier,
                filters: [{ oneOf: [{ documentType: DocumentTypes.TaxpayerCard, docStatus: [DocStatus.Ok] }] }],
            })
            expect(documentsServiceClient.getDocumentsToProcess).not.toHaveBeenCalled()
            expect(edrSpy).not.toHaveBeenCalled()
            expect(diiaIdSpy).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.EdrRegistryUnavailable} processCode when the registry is unavailable`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()
            vi.spyOn(edrProvider, 'searchSubjects').mockRejectedValueOnce(new Error('EDR is unavailable'))
            const autoStopSpy = vi.spyOn(edrProvider, 'checkSubjectAutoStop')
            const diiaIdSpy = vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2')

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: true }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.EdrRegistryUnavailable))
            expect(edrProvider.searchSubjects).toHaveBeenCalledWith(session.user.itn)
            expect(autoStopSpy).not.toHaveBeenCalled()
            expect(userServiceClient.hasDocuments).toHaveBeenCalledOnce()
            expect(documentsServiceClient.getDocumentsToProcess).toHaveBeenCalledOnce()
            expect(diiaIdSpy).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.EdrSubjectNotFound} processCode when the registry does not find the subject`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()
            vi.spyOn(edrProvider, 'searchSubjects').mockResolvedValueOnce({ isFound: false })

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: true }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.EdrSubjectNotFound))
        })

        it(`should return ${ProcessCodes.EdrSubjectNotFound} processCode when the registry answers ${HttpStatusCode.NOT_FOUND} to the subject search`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            vi.spyOn(userServiceClient, 'hasDocuments').mockResolvedValueOnce({ hasDocuments: true, missingDocuments: [] })
            const receiveDirectSpy = vi
                .spyOn(external, 'receiveDirect')
                .mockResolvedValueOnce({ errors: { code: HttpStatusCode.NOT_FOUND, message: 'Subject not found' } })

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: true }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.EdrSubjectNotFound))
            expect(receiveDirectSpy).toHaveBeenCalledExactlyOnceWith(
                ExternalEvents.SearchSubjects,
                { code: session.user.itn },
                expect.objectContaining({ timeout: config.providers.edr.requestTimeoutMs }),
            )
        })

        it(`should return ${ProcessCodes.EdrRegistryUnavailable} processCode when the registry answers the subject search with another error`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            vi.spyOn(userServiceClient, 'hasDocuments').mockResolvedValueOnce({ hasDocuments: true, missingDocuments: [] })
            vi.spyOn(external, 'receiveDirect').mockResolvedValueOnce({
                errors: { code: HttpStatusCode.INTERNAL_SERVER_ERROR, message: 'Registry error', inner_code: 1001 },
            })

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: true }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.EdrRegistryUnavailable))
        })

        it('should return fopAlreadyClosed restriction screen when the registry answers the subject search without the subject list', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            vi.spyOn(userServiceClient, 'hasDocuments').mockResolvedValueOnce({ hasDocuments: true, missingDocuments: [] })
            vi.spyOn(external, 'receiveDirect').mockResolvedValueOnce({})

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: true }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedRestrictionScreen(ServiceRestrictions.FopAlreadyClosed))
        })

        it.each([
            { case: 'no subjects', subjects: [] },
            { case: 'only a terminated subject', subjects: [getEdrSubject(terminatedSubjectState)] },
            { case: 'subjects without the state', subjects: [{ id: 1, code: '0000000000' }] },
        ])(
            'should return fopAlreadyClosed restriction screen when the registry has $case',
            async ({ subjects }: { subjects: EdrSubject[] }) => {
                // Arrange
                const session = testKit.session.getUserSession()

                mockEligibleUser()
                vi.spyOn(edrProvider, 'searchSubjects').mockResolvedValueOnce({ isFound: true, subjects })
                const diiaIdSpy = vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2')

                // Act
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo(
                    { nfc: true },
                    clientCallOptions({ session }),
                )

                // Assert
                expect(result).toEqual<ActionResult>(getExpectedRestrictionScreen(ServiceRestrictions.FopAlreadyClosed))
                expect(userServiceClient.hasDocuments).toHaveBeenCalledOnce()
                expect(documentsServiceClient.getDocumentsToProcess).toHaveBeenCalledOnce()
                expect(diiaIdSpy).not.toHaveBeenCalled()
            },
        )

        it('should return the onboarding screen when a registered subject is among the terminated ones', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()
            vi.spyOn(edrProvider, 'searchSubjects').mockResolvedValueOnce({
                isFound: true,
                subjects: [getEdrSubject(terminatedSubjectState), getEdrSubject(EdrSubjectStates.Registered)],
            })
            const autoStopSpy = vi.spyOn(edrProvider, 'checkSubjectAutoStop')

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: true }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedOnboardingScreen())
            expect(autoStopSpy).not.toHaveBeenCalled()
        })

        it('should return missingIdentityDocuments restriction screen when the user has no identity document', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()
            vi.spyOn(documentsServiceClient, 'getDocumentsToProcess').mockResolvedValueOnce(
                getDocumentsToProcessResponse({ internalPassport: [], foreignPassport: [] }),
            )
            const diiaIdSpy = vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2')

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: false }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedRestrictionScreen(ServiceRestrictions.MissingIdentityDocuments))
            expect(edrProvider.searchSubjects).not.toHaveBeenCalled()
            expect(documentsServiceClient.getDocumentsToProcess).toHaveBeenCalledWith(
                { documentTypes: ['internal-passport', 'foreign-passport', 'residence-permit-permanent', 'residence-permit-temporary'] },
                expect.anything(),
            )
            expect(diiaIdSpy).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.DemographicRegistryUnavailable} processCode when the registry does not return the identity documents`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()
            vi.spyOn(documentsServiceClient, 'getDocumentsToProcess').mockResolvedValueOnce(
                getDocumentsToProcessResponse({ internalPassport: [], foreignPassport: [] }, HttpStatusCode.INTERNAL_SERVER_ERROR),
            )
            const diiaIdSpy = vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2')

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: false }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.DemographicRegistryUnavailable))
            expect(edrProvider.searchSubjects).not.toHaveBeenCalled()
            expect(diiaIdSpy).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.DemographicRegistryUnavailable} processCode when documents service fails`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const error = new Error('Documents service is unavailable')
            const restrictionService = app.container.resolve<FopClosureRestrictionService>('fopClosureRestrictionService')
            const loggerSpy = vi.spyOn(restrictionService['logger'], 'error')

            mockEligibleUser()
            vi.spyOn(documentsServiceClient, 'getDocumentsToProcess').mockRejectedValueOnce(error)

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: true }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.DemographicRegistryUnavailable))
            expect(edrProvider.searchSubjects).not.toHaveBeenCalled()
            expect(loggerSpy).toHaveBeenCalledWith('Failed to get identity documents', { err: error })
        })

        it('should accept an identity document when the registry of another document type is unavailable', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()
            vi.spyOn(documentsServiceClient, 'getDocumentsToProcess').mockResolvedValueOnce({
                ...getDocumentsToProcessResponse({ internalPassport: [] }, HttpStatusCode.INTERNAL_SERVER_ERROR),
                ...getDocumentsToProcessResponse({ foreignPassport: [{}] }),
            })

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: true }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedOnboardingScreen())
            expect(edrProvider.searchSubjects).toHaveBeenCalledWith(session.user.itn)
        })

        it.each([
            { documentType: 'internalPassport', response: getDocumentsToProcessResponse({ internalPassport: [{}] }) },
            { documentType: 'foreignPassport', response: getDocumentsToProcessResponse({ foreignPassport: [{}] }) },
            { documentType: 'residencePermitPermanent', response: getDocumentsToProcessResponse({ residencePermitPermanent: [{}] }) },
            { documentType: 'residencePermitTemporary', response: getDocumentsToProcessResponse({ residencePermitTemporary: [{}] }) },
        ])('should accept the $documentType as the only identity document', async ({ response }) => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()
            vi.spyOn(documentsServiceClient, 'getDocumentsToProcess').mockResolvedValueOnce(response)

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: true }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedOnboardingScreen())
        })

        it.each([
            { hasDiiaId: false, schemaCode: AuthSchemaCodes.DiiaIdCreation },
            { hasDiiaId: true, schemaCode: AuthSchemaCodes.DiiaIdSigning },
        ])(
            'should return missingNfc restriction screen when the device has no NFC and the $schemaCode scheme requires it',
            async ({ hasDiiaId, schemaCode }) => {
                // Arrange
                const session = testKit.session.getUserSession()

                mockEligibleUser()
                mockHasDiiaId(hasDiiaId)
                mockNfcAuthMethod(true)

                // Act
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo(
                    { nfc: false },
                    clientCallOptions({ session }),
                )

                // Assert
                expect(result).toEqual<ActionResult>(getExpectedRestrictionScreen(ServiceRestrictions.MissingNfc))
                expect(diiaSignaturePrivateClient.hasDiiaIdIdentifierV2).toHaveBeenCalledWith({
                    userIdentifier: session.user.identifier,
                    mobileUid: session.user.mobileUid,
                })
                expect(authServicePrivateClient.hasAuthSchemaActiveMethod).toHaveBeenCalledWith({
                    code: schemaCode,
                    method: AuthMethods.Nfc,
                })
            },
        )

        it.each([
            { hasDiiaId: false, schemaCode: AuthSchemaCodes.DiiaIdCreation },
            { hasDiiaId: true, schemaCode: AuthSchemaCodes.DiiaIdSigning },
        ])(
            'should pass the NFC check when the device has no NFC and the $schemaCode scheme does not require it',
            async ({ hasDiiaId, schemaCode }) => {
                // Arrange
                const session = testKit.session.getUserSession()

                mockEligibleUser()
                mockHasDiiaId(hasDiiaId)
                mockNfcAuthMethod(false)

                // Act
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo(
                    { nfc: false },
                    clientCallOptions({ session }),
                )

                // Assert
                expect(result).toEqual<ActionResult>(getExpectedOnboardingScreen())
                expect(authServicePrivateClient.hasAuthSchemaActiveMethod).toHaveBeenCalledWith({
                    code: schemaCode,
                    method: AuthMethods.Nfc,
                })
            },
        )

        it('should check the NFC scheme when the app does not pass the nfc flag', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()
            mockHasDiiaId(true)
            mockNfcAuthMethod(true)

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedRestrictionScreen(ServiceRestrictions.MissingNfc))
            expect(authServicePrivateClient.hasAuthSchemaActiveMethod).toHaveBeenCalledWith({
                code: AuthSchemaCodes.DiiaIdSigning,
                method: AuthMethods.Nfc,
            })
        })

        it('should skip the Diia signature check when the device supports NFC', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()
            const diiaIdSpy = vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2')
            const nfcAuthMethodSpy = vi.spyOn(authServicePrivateClient, 'hasAuthSchemaActiveMethod')

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: true }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedOnboardingScreen())
            expect(diiaIdSpy).not.toHaveBeenCalled()
            expect(nfcAuthMethodSpy).not.toHaveBeenCalled()
        })

        it(`should check the ${AuthSchemaCodes.DiiaIdCreation} scheme when the Diia signature service denies the diia id check`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()
            vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2').mockRejectedValueOnce(
                new AccessDeniedError('Diia id check denied'),
            )
            mockNfcAuthMethod(true)

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: false }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedRestrictionScreen(ServiceRestrictions.MissingNfc))
            expect(authServicePrivateClient.hasAuthSchemaActiveMethod).toHaveBeenCalledWith({
                code: AuthSchemaCodes.DiiaIdCreation,
                method: AuthMethods.Nfc,
            })
        })

        it('should fail without the NFC check when the Diia signature service fails the diia id check', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const diiaSignatureErrorMessage = 'Diia signature service is unavailable'

            mockEligibleUser()
            vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2').mockRejectedValueOnce(
                new ApiError(diiaSignatureErrorMessage, HttpStatusCode.INTERNAL_SERVER_ERROR),
            )
            const nfcAuthMethodSpy = vi.spyOn(authServicePrivateClient, 'hasAuthSchemaActiveMethod')

            // Act & Assert
            await expect(
                privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: false }, clientCallOptions({ session })),
            ).rejects.toMatchObject({ message: expect.stringContaining(diiaSignatureErrorMessage) })
            expect(nfcAuthMethodSpy).not.toHaveBeenCalled()
        })

        it('should fail when the auth service fails the NFC scheme check', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const authErrorMessage = 'Auth service is unavailable'

            mockEligibleUser()
            mockHasDiiaId(true)
            vi.spyOn(authServicePrivateClient, 'hasAuthSchemaActiveMethod').mockRejectedValueOnce(
                new ApiError(authErrorMessage, HttpStatusCode.INTERNAL_SERVER_ERROR),
            )

            // Act & Assert
            await expect(
                privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: false }, clientCallOptions({ session })),
            ).rejects.toMatchObject({ message: expect.stringContaining(authErrorMessage) })
        })

        it('should check the NFC before the registry and not reach the registry when NFC is required', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()
            mockHasDiiaId(true)
            mockNfcAuthMethod(true)

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: false }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedRestrictionScreen(ServiceRestrictions.MissingNfc))
            expect(edrProvider.searchSubjects).not.toHaveBeenCalled()
        })

        it('should prefer the taxpayer card restriction over the NFC one', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            vi.spyOn(userServiceClient, 'hasDocuments').mockResolvedValueOnce({ hasDocuments: false, missingDocuments: [] })
            vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2').mockResolvedValue({ hasDiiaIdIdentifierResult: false })

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: false }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.RnokppNotVerified))
        })

        it('should prefer an existing application card over the restrictions', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const hasDocumentsSpy = vi.spyOn(userServiceClient, 'hasDocuments')
            const edrSpy = vi.spyOn(edrProvider, 'searchSubjects')
            const diiaIdSpy = vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2')

            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Sending,
                ...getSpreadDates(1),
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo(
                    { nfc: false },
                    clientCallOptions({ session }),
                )

                expect(getTableBlock(result)?.chipStatusAtm?.name).toBe(localesFopClosure['home.application.chipStatusAtm.sending'])
                expect(hasDocumentsSpy).not.toHaveBeenCalled()
                expect(documentsServiceClient.getDocumentsToProcess).not.toHaveBeenCalled()
                expect(edrSpy).not.toHaveBeenCalled()
                expect(diiaIdSpy).not.toHaveBeenCalled()
            } finally {
                await cleanup([application.applicationId])
            }
        })
    })

    describe('onboarding', () => {
        it('should return the onboarding screen when the user has no applications', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({ nfc: true }, clientCallOptions({ session }))

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedOnboardingScreen())
        })

        it.each([{ status: FopClosureApplicationStatuses.Cancelled }, { status: FopClosureApplicationStatuses.Closed }])(
            'should return the onboarding screen when the latest application is $status',
            async ({ status }) => {
                // Arrange
                const session = testKit.session.getUserSession()

                mockEligibleUser()

                const application = await seedApplication(session.user.identifier, { status, ...getSpreadDates(1), applicationFileId })

                try {
                    // Act & Assert
                    const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo(
                        { nfc: true },
                        clientCallOptions({ session }),
                    )

                    expect(result).toEqual<ActionResult>(getExpectedOnboardingScreen())
                } finally {
                    await cleanup([application.applicationId])
                }
            },
        )
        it.each([{ status: FopClosureApplicationStatuses.Rejected }, { status: FopClosureApplicationStatuses.Expired }])(
            'should return the onboarding screen for a new application when the latest application is $status and keep it',
            async ({ status }) => {
                // Arrange
                const session = testKit.session.getUserSession()

                mockEligibleUser()

                const application = await seedApplication(session.user.identifier, { status, ...getSpreadDates(1), applicationFileId })

                try {
                    // Act
                    const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo(
                        { nfc: true, newApplication: true },
                        clientCallOptions({ session }),
                    )

                    // Assert
                    expect(result).toEqual<ActionResult>(getExpectedOnboardingScreen())
                    expect((await findApplication(application.applicationId))?.status).toBe(status)
                } finally {
                    await cleanup([application.applicationId])
                }
            },
        )

        it.each([
            { status: FopClosureApplicationStatuses.Draft },
            { status: FopClosureApplicationStatuses.SignatureAwaiting },
            { status: FopClosureApplicationStatuses.Sending },
        ])('should return the $status application card even for a new application', async ({ status }) => {
            // Arrange
            const session = testKit.session.getUserSession()

            const userServiceSpy = vi.spyOn(userServiceClient, 'hasDocuments')
            const application = await seedApplication(session.user.identifier, { status, ...getSpreadDates(1) })

            try {
                // Act
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo(
                    { nfc: true, newApplication: true },
                    clientCallOptions({ session }),
                )

                // Assert
                expect(getTableBlock(result)?.chipStatusAtm?.name).toBe(localesFopClosure[`home.application.chipStatusAtm.${status}`])
                expect(userServiceSpy).not.toHaveBeenCalled()
            } finally {
                await cleanup([application.applicationId])
            }
        })
    })

    describe('application statuses', () => {
        it('should render the draft card with the continue and cancel buttons before «Далі» on the contacts screen', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const { createdAt, statusDate } = getSpreadDates(1)
            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Draft,
                createdAt,
                statusDate,
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(result).toEqual<ActionResult>({
                    topGroup: getExpectedTopGroup(),
                    body: [
                        getExpectedTitleLabelMlc(),
                        getExpectedTableBlockOrgV2({
                            chipName: localesFopClosure['home.application.chipStatusAtm.draft'],
                            chipType: ChipStatusAtmType.blue,
                            label: formatApplicationDate(createdAt),
                            fullName: getFullName(session),
                            rnokpp: session.user.itn,
                            attentionKey: 'home.application.attentionIconMessageMlc.text.draft',
                            attentionParams: { hours: config.fopClosure.application.draftTtlMs / DurationMs.Hour },
                        }),
                    ],
                    centeredBody: [],
                    bottomGroup: [
                        getExpectedContinueApplicationButton(application.applicationId),
                        getExpectedHomeCancelApplicationButton(application.applicationId),
                    ],
                })
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it('should render the awaiting signature card with the creation date, the signing note and no pdf button', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const presignedUrlSpy = vi.spyOn(fileClient, 'getPresignedUrlV2')

            const { createdAt, statusDate } = getSpreadDates(1)
            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                createdAt,
                statusDate,
                applicationFileId,
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(result).toEqual<ActionResult>({
                    topGroup: getExpectedTopGroup(),
                    body: [
                        getExpectedTitleLabelMlc(),
                        getExpectedTableBlockOrgV2({
                            chipName: localesFopClosure['home.application.chipStatusAtm.signatureAwaiting'],
                            chipType: ChipStatusAtmType.blue,
                            label: formatApplicationDate(createdAt),
                            fullName: getFullName(session),
                            rnokpp: session.user.itn,
                            attentionKey: 'home.application.attentionIconMessageMlc.text.draft',
                            attentionParams: { hours: config.fopClosure.application.draftTtlMs / DurationMs.Hour },
                        }),
                    ],
                    centeredBody: [],
                    bottomGroup: [
                        getExpectedSignApplicationButton(application.applicationId),
                        getExpectedHomeCancelApplicationButton(application.applicationId),
                    ],
                })
                expect(presignedUrlSpy).not.toHaveBeenCalled()
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it.each([
            {
                status: FopClosureApplicationStatuses.Sending,
                chipName: localesFopClosure['home.application.chipStatusAtm.sending'],
                chipType: ChipStatusAtmType.pending,
                description: undefined,
                attentionKey: undefined,
                getAttentionParams: (): AttentionParams | undefined => undefined,
                bottomGroup: [],
                seedOverrides: {},
                extractFileUrl: undefined,
                presignedFileIds: [applicationFileId],
            },
            {
                status: FopClosureApplicationStatuses.Accepted,
                chipName: localesFopClosure['home.application.chipStatusAtm.accepted'],
                chipType: ChipStatusAtmType.success,
                description: undefined,
                attentionKey: 'home.application.attentionIconMessageMlc.text.accepted' as const,
                getAttentionParams: (): AttentionParams => ({ days: config.fopClosure.application.statusTimeClosedMs / DurationMs.Day }),
                bottomGroup: [getExpectedFopDetailsButton()],
                seedOverrides: { extractFileId },
                extractFileUrl,
                presignedFileIds: [applicationFileId, extractFileId],
            },
            {
                status: FopClosureApplicationStatuses.Rejected,
                chipName: localesFopClosure['home.application.chipStatusAtm.rejected'],
                chipType: ChipStatusAtmType.fail,
                description: localesFopClosure['home.application.tableMainHeadingMlc.description.rejected'].replace(
                    '{{reason}}',
                    rejectionReason,
                ),
                attentionKey: undefined,
                getAttentionParams: (): AttentionParams | undefined => undefined,
                bottomGroup: [getExpectedNewApplicationButton()],
                seedOverrides: {},
                extractFileUrl: undefined,
                presignedFileIds: [applicationFileId],
            },
            {
                status: FopClosureApplicationStatuses.Expired,
                chipName: localesFopClosure['home.application.chipStatusAtm.expired'],
                chipType: ChipStatusAtmType.fail,
                description: localesFopClosure['home.application.tableMainHeadingMlc.description.sendingFailed'],
                attentionKey: undefined,
                getAttentionParams: (): AttentionParams | undefined => undefined,
                bottomGroup: [getExpectedNewApplicationButton()],
                seedOverrides: { reasonCode: FopClosureApplicationReasonCodes.SendingFailed },
                extractFileUrl: undefined,
                presignedFileIds: [applicationFileId],
            },
            {
                status: FopClosureApplicationStatuses.Expired,
                chipName: localesFopClosure['home.application.chipStatusAtm.expired'],
                chipType: ChipStatusAtmType.fail,
                description: localesFopClosure['home.application.tableMainHeadingMlc.description.sendingUnconfirmed'],
                attentionKey: undefined,
                getAttentionParams: (): AttentionParams | undefined => undefined,
                bottomGroup: [getExpectedNewApplicationButton()],
                seedOverrides: { reasonCode: FopClosureApplicationReasonCodes.SendingUnconfirmed },
                extractFileUrl: undefined,
                presignedFileIds: [applicationFileId],
            },
        ])('should render the $status card with the submission date and the pdf button', async (params) => {
            // Arrange
            const {
                status,
                chipName,
                chipType,
                description,
                attentionKey,
                getAttentionParams,
                bottomGroup,
                seedOverrides,
                extractFileUrl: expectedExtractFileUrl,
                presignedFileIds,
            } = params
            const session = testKit.session.getUserSession()

            const presignedUrlSpy = vi
                .spyOn(fileClient, 'getPresignedUrlV2')
                .mockResolvedValueOnce({ url: applicationFileUrl })
                .mockResolvedValueOnce({ url: extractFileUrl })

            const dates = getSpreadDates(1)
            const application = await seedApplication(session.user.identifier, {
                status,
                ...dates,
                applicationFileId,
                rejectionReason,
                ...seedOverrides,
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(result).toEqual<ActionResult>({
                    topGroup: getExpectedTopGroup(),
                    body: [
                        getExpectedTitleLabelMlc(),
                        getExpectedTableBlockOrgV2({
                            chipName,
                            chipType,
                            label: formatApplicationDate(dates.submittedAt),
                            fullName: getFullName(session),
                            rnokpp: session.user.itn,
                            description,
                            attentionKey,
                            attentionParams: getAttentionParams(),
                        }),
                        getExpectedPdfOutlineButtonOrg(application.applicationId, applicationFileUrl, expectedExtractFileUrl),
                    ],
                    centeredBody: [],
                    bottomGroup,
                })
                expect(presignedUrlSpy.mock.calls).toEqual(presignedFileIds.map((id) => [{ id }]))
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it('should omit the rejection reason when the registry has not returned it', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            vi.spyOn(fileClient, 'getPresignedUrlV2').mockResolvedValueOnce({ url: applicationFileUrl })

            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Rejected,
                ...getSpreadDates(1),
                applicationFileId,
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(getTableBlock(result)?.tableMainHeadingMlc?.description).toBeUndefined()
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it('should show ПІБ and РНОКПП from the application data instead of the session', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            vi.spyOn(fileClient, 'getPresignedUrlV2').mockResolvedValue({ url: applicationFileUrl })

            const dataId = await fopClosureApplicationDataRepository.create(applicantData)
            const dates = getSpreadDates(1)
            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Accepted,
                ...dates,
                applicationFileId,
                extractFileId,
                dataId,
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(getTableBlock(result)).toEqual(
                    getExpectedTableBlockOrgV2({
                        chipName: localesFopClosure['home.application.chipStatusAtm.accepted'],
                        chipType: ChipStatusAtmType.success,
                        label: formatApplicationDate(dates.submittedAt),
                        fullName: 'Datalastname Datafirstname Datamiddlename',
                        rnokpp: applicantData.rnokpp,
                        attentionKey: 'home.application.attentionIconMessageMlc.text.accepted',
                        attentionParams: { days: config.fopClosure.application.statusTimeClosedMs / DurationMs.Day },
                    }).tableBlockOrgV2,
                )
            } finally {
                await cleanup([application.applicationId])
                await fopClosureApplicationDataRepository.remove(dataId)
            }
        })

        it('should fall back to ПІБ and РНОКПП from the session when the application data is gone', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const dates = getSpreadDates(1)
            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Sending,
                ...dates,
                dataId: new Types.ObjectId(),
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(getTableBlock(result)).toEqual(
                    getExpectedTableBlockOrgV2({
                        chipName: localesFopClosure['home.application.chipStatusAtm.sending'],
                        chipType: ChipStatusAtmType.pending,
                        label: formatApplicationDate(dates.submittedAt),
                        fullName: getFullName(session),
                        rnokpp: session.user.itn,
                    }).tableBlockOrgV2,
                )
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it('should omit the pdf button when the application has no file', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const presignedUrlSpy = vi.spyOn(fileClient, 'getPresignedUrlV2')

            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Sending,
                ...getSpreadDates(1),
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(result.body).toHaveLength(2)
                expect(result.body.at(-1)?.outlineButtonOrg).toBeUndefined()
                expect(presignedUrlSpy).not.toHaveBeenCalled()
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it('should omit the pdf button when file service is unavailable', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            vi.spyOn(fileClient, 'getPresignedUrlV2').mockRejectedValueOnce(new Error('File service is unavailable'))

            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Rejected,
                ...getSpreadDates(1),
                applicationFileId,
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(result.body).toHaveLength(2)
                expect(getTableBlock(result)?.chipStatusAtm?.name).toBe(localesFopClosure['home.application.chipStatusAtm.rejected'])
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it(`should add the extract button to the pdf button of the ${FopClosureApplicationStatuses.Accepted} card`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const presignedUrlSpy = vi
                .spyOn(fileClient, 'getPresignedUrlV2')
                .mockResolvedValueOnce({ url: applicationFileUrl })
                .mockResolvedValueOnce({ url: extractFileUrl })

            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Accepted,
                ...getSpreadDates(1),
                applicationFileId,
                extractFileId,
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(result.body.at(-1)).toEqual(
                    getExpectedPdfOutlineButtonOrg(application.applicationId, applicationFileUrl, extractFileUrl),
                )
                expect(presignedUrlSpy).toHaveBeenNthCalledWith(1, { id: applicationFileId })
                expect(presignedUrlSpy).toHaveBeenNthCalledWith(2, { id: extractFileId })
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it(`should return ${ProcessCodes.EdrRegistryUnavailable} processCode when file service does not give the extract url`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            vi.spyOn(fileClient, 'getPresignedUrlV2')
                .mockResolvedValueOnce({ url: applicationFileUrl })
                .mockRejectedValueOnce(new Error('File service is unavailable'))

            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Accepted,
                ...getSpreadDates(1),
                applicationFileId,
                extractFileId,
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.EdrRegistryUnavailable))
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it.each([FopClosureApplicationStatuses.Sending, FopClosureApplicationStatuses.Rejected, FopClosureApplicationStatuses.Expired])(
            'should not request the extract of the %s application',
            async (status) => {
                // Arrange
                const session = testKit.session.getUserSession()

                const presignedUrlSpy = vi.spyOn(fileClient, 'getPresignedUrlV2').mockResolvedValue({ url: applicationFileUrl })
                const extractSpy = vi.spyOn(edrProvider, 'getSubjectAutoStopExtract')

                const application = await seedApplication(session.user.identifier, {
                    status,
                    ...getSpreadDates(1),
                    applicationFileId,
                })

                try {
                    // Act & Assert
                    const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                    expect(result.body).toContainEqual(getExpectedPdfOutlineButtonOrg(application.applicationId, applicationFileUrl))
                    expect(presignedUrlSpy).toHaveBeenCalledExactlyOnceWith({ id: applicationFileId })
                    expect(extractSpy).not.toHaveBeenCalled()
                } finally {
                    await cleanup([application.applicationId])
                }
            },
        )

        describe(`extract of the ${FopClosureApplicationStatuses.Accepted} application not fetched in the background`, () => {
            it('should fetch the extract from the registry, attach it and add the extract button', async () => {
                // Arrange
                const session = testKit.session.getUserSession()

                const extractSpy = vi.spyOn(edrProvider, 'getSubjectAutoStopExtract').mockResolvedValueOnce(extractContent)
                const uploadSpy = vi.spyOn(fileClient, 'uploadPrivateFile').mockResolvedValueOnce({ id: extractFileId })

                vi.spyOn(fileClient, 'getPresignedUrlV2')
                    .mockResolvedValueOnce({ url: applicationFileUrl })
                    .mockResolvedValueOnce({ url: extractFileUrl })

                const { application, dataId } = await seedAcceptedWithCode(session.user.identifier)

                try {
                    // Act & Assert
                    const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                    expect(result.body.at(-1)).toEqual(
                        getExpectedPdfOutlineButtonOrg(application.applicationId, applicationFileUrl, extractFileUrl),
                    )
                    expect(extractSpy).toHaveBeenCalledExactlyOnceWith(code, config.providers.edr.requestTimeoutMs)
                    expect(uploadSpy).toHaveBeenCalledOnce()
                    expect((await findApplication(application.applicationId))?.extractFileId).toBe(extractFileId)
                } finally {
                    await cleanup([application.applicationId])
                    await fopClosureApplicationDataRepository.remove(dataId)
                }
            })

            it(`should return ${ProcessCodes.EdrRegistryUnavailable} processCode when the registry does not give the extract`, async () => {
                // Arrange
                const session = testKit.session.getUserSession()

                vi.spyOn(edrProvider, 'getSubjectAutoStopExtract').mockRejectedValueOnce(new Error('Timeout'))
                const uploadSpy = vi.spyOn(fileClient, 'uploadPrivateFile')

                const { application, dataId } = await seedAcceptedWithCode(session.user.identifier)

                try {
                    // Act & Assert
                    const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                    expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.EdrRegistryUnavailable))
                    expect(uploadSpy).not.toHaveBeenCalled()
                    expect((await findApplication(application.applicationId))?.extractFileId).toBeUndefined()
                } finally {
                    await cleanup([application.applicationId])
                    await fopClosureApplicationDataRepository.remove(dataId)
                }
            })

            it(`should return ${ProcessCodes.EdrRegistryUnavailable} processCode when the data has no access code`, async () => {
                // Arrange
                const session = testKit.session.getUserSession()

                const extractSpy = vi.spyOn(edrProvider, 'getSubjectAutoStopExtract')
                const presignedUrlSpy = vi.spyOn(fileClient, 'getPresignedUrlV2')

                const { application, dataId } = await seedAcceptedWithCode(session.user.identifier, applicantData)

                try {
                    // Act & Assert
                    const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                    expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.EdrRegistryUnavailable))
                    expect(extractSpy).not.toHaveBeenCalled()
                    expect(presignedUrlSpy).not.toHaveBeenCalled()
                } finally {
                    await cleanup([application.applicationId])
                    await fopClosureApplicationDataRepository.remove(dataId)
                }
            })

            it(`should return ${ProcessCodes.EdrRegistryUnavailable} processCode when file service does not save the extract`, async () => {
                // Arrange
                const session = testKit.session.getUserSession()

                vi.spyOn(edrProvider, 'getSubjectAutoStopExtract').mockResolvedValueOnce(extractContent)
                vi.spyOn(fileClient, 'uploadPrivateFile').mockRejectedValueOnce(new Error('File service is unavailable'))
                const presignedUrlSpy = vi.spyOn(fileClient, 'getPresignedUrlV2')

                const { application, dataId } = await seedAcceptedWithCode(session.user.identifier)

                try {
                    // Act & Assert
                    const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                    expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.EdrRegistryUnavailable))
                    expect(presignedUrlSpy).not.toHaveBeenCalled()
                    expect((await findApplication(application.applicationId))?.extractFileId).toBeUndefined()
                } finally {
                    await cleanup([application.applicationId])
                    await fopClosureApplicationDataRepository.remove(dataId)
                }
            })

            it('should remove its own extract and show the attached one when the extract was attached meanwhile', async () => {
                // Arrange
                const session = testKit.session.getUserSession()
                const attachedExtractFileId = 'attached-extract-pdf-file-id'

                const { application, dataId } = await seedAcceptedWithCode(session.user.identifier)

                vi.spyOn(edrProvider, 'getSubjectAutoStopExtract').mockImplementationOnce(async () => {
                    await dbUtils(app).fopClosureApplication.updateBy('applicationId', [application.applicationId], {
                        extractFileId: attachedExtractFileId,
                    })

                    return extractContent
                })
                vi.spyOn(fileClient, 'uploadPrivateFile').mockResolvedValueOnce({ id: extractFileId })
                const deleteSpy = vi.spyOn(fileClient, 'deleteStorageFile').mockResolvedValueOnce({})
                const presignedUrlSpy = vi
                    .spyOn(fileClient, 'getPresignedUrlV2')
                    .mockResolvedValueOnce({ url: applicationFileUrl })
                    .mockResolvedValueOnce({ url: extractFileUrl })

                try {
                    // Act & Assert
                    const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                    expect(result.body.at(-1)).toEqual(
                        getExpectedPdfOutlineButtonOrg(application.applicationId, applicationFileUrl, extractFileUrl),
                    )
                    expect(deleteSpy).toHaveBeenCalledExactlyOnceWith({ id: extractFileId })
                    expect(presignedUrlSpy).toHaveBeenNthCalledWith(2, { id: attachedExtractFileId })
                    expect((await findApplication(application.applicationId))?.extractFileId).toBe(attachedExtractFileId)
                } finally {
                    await cleanup([application.applicationId])
                    await fopClosureApplicationDataRepository.remove(dataId)
                }
            })
        })

        it.each([
            { error: new ApiError('Storage file not found', HttpStatusCode.NOT_FOUND), case: 'is already gone' },
            { error: new ApiError('File service is unavailable', HttpStatusCode.INTERNAL_SERVER_ERROR), case: 'cannot be removed' },
        ])('should show the attached extract when its own extract $case', async ({ error }) => {
            // Arrange
            const session = testKit.session.getUserSession()
            const attachedExtractFileId = 'attached-extract-pdf-file-id'

            const { application, dataId } = await seedAcceptedWithCode(session.user.identifier)

            vi.spyOn(edrProvider, 'getSubjectAutoStopExtract').mockImplementationOnce(async () => {
                await dbUtils(app).fopClosureApplication.updateBy('applicationId', [application.applicationId], {
                    extractFileId: attachedExtractFileId,
                })

                return extractContent
            })
            vi.spyOn(fileClient, 'uploadPrivateFile').mockResolvedValueOnce({ id: extractFileId })
            const deleteSpy = vi.spyOn(fileClient, 'deleteStorageFile').mockRejectedValueOnce(error)

            vi.spyOn(fileClient, 'getPresignedUrlV2')
                .mockResolvedValueOnce({ url: applicationFileUrl })
                .mockResolvedValueOnce({ url: extractFileUrl })

            try {
                // Act
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                // Assert
                expect(result.body.at(-1)).toEqual(
                    getExpectedPdfOutlineButtonOrg(application.applicationId, applicationFileUrl, extractFileUrl),
                )
                expect(deleteSpy).toHaveBeenCalledExactlyOnceWith({ id: extractFileId })
            } finally {
                await cleanup([application.applicationId])
                await fopClosureApplicationDataRepository.remove(dataId)
            }
        })

        it('should join the full name without a trailing space when the middle name is missing', async () => {
            // Arrange
            const session = testKit.session.getUserSession({ mName: undefined })
            const { lName, fName } = session.user

            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Sending,
                ...getSpreadDates(1),
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(getTableBlock(result)?.items[0]?.tableItemVerticalMlc?.value).toBe(`${lName} ${fName}`)
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it('should return the card of the newest application when there are several', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            vi.spyOn(fileClient, 'getPresignedUrlV2').mockResolvedValue({ url: applicationFileUrl })

            const older = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Expired,
                ...getSpreadDates(5),
                applicationFileId,
            })
            const newest = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Accepted,
                ...getSpreadDates(1),
                applicationFileId,
                extractFileId,
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo({}, clientCallOptions({ session }))

                expect(result.body).toContainEqual(
                    getExpectedPdfOutlineButtonOrg(newest.applicationId, applicationFileUrl, applicationFileUrl),
                )
                expect(result.body).not.toContainEqual(getExpectedPdfOutlineButtonOrg(older.applicationId, applicationFileUrl))
                expect(getTableBlock(result)?.chipStatusAtm?.name).toBe(localesFopClosure['home.application.chipStatusAtm.accepted'])
            } finally {
                await cleanup([older.applicationId, newest.applicationId])
            }
        })
    })

    describe('deep link from a push', () => {
        it.each([
            FopClosureApplicationStatuses.Draft,
            FopClosureApplicationStatuses.SignatureAwaiting,
            FopClosureApplicationStatuses.Sending,
            FopClosureApplicationStatuses.Accepted,
        ])(`should return ${ProcessCodes.NewerApplicationSubmitted} processCode when a newer %s application exists`, async (status) => {
            // Arrange
            const session = testKit.session.getUserSession()

            const older = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Expired,
                ...getSpreadDates(5),
            })
            const newest = await seedApplication(session.user.identifier, { status, ...getSpreadDates(1) })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo(
                    { id: older.applicationId },
                    clientCallOptions({ session }),
                )

                expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.NewerApplicationSubmitted))
            } finally {
                await cleanup([older.applicationId, newest.applicationId])
            }
        })

        it('should render the card when the referenced application is the newest one', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const application = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Sending,
                ...getSpreadDates(1),
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo(
                    { id: application.applicationId },
                    clientCallOptions({ session }),
                )

                expect(result.processCode).toBeUndefined()
                expect(getTableBlock(result)?.chipStatusAtm?.name).toBe(localesFopClosure['home.application.chipStatusAtm.sending'])
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it(`should return the onboarding screen without the popup when the newest application is ${FopClosureApplicationStatuses.Cancelled}`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            mockEligibleUser()

            const older = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Expired,
                ...getSpreadDates(5),
            })
            const newest = await seedApplication(session.user.identifier, {
                status: FopClosureApplicationStatuses.Cancelled,
                ...getSpreadDates(1),
            })

            try {
                // Act & Assert
                const result = await privateEntrepreneurServiceClient.getFopClosureServiceInfo(
                    { id: older.applicationId, nfc: true },
                    clientCallOptions({ session }),
                )

                expect(result).toEqual<ActionResult>(getExpectedOnboardingScreen())
            } finally {
                await cleanup([older.applicationId, newest.applicationId])
            }
        })

        it('should reject an applicationId that belongs to another user', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const otherSession = testKit.session.getUserSession()

            const application = await seedApplication(otherSession.user.identifier, {
                status: FopClosureApplicationStatuses.Sending,
                ...getSpreadDates(1),
            })

            try {
                // Act & Assert
                await expect(
                    privateEntrepreneurServiceClient.getFopClosureServiceInfo(
                        { id: application.applicationId },
                        clientCallOptions({ session }),
                    ),
                ).rejects.toMatchObject({ message: expect.stringContaining(applicationNotFoundMessage) })
            } finally {
                await cleanup([application.applicationId])
            }
        })

        it('should reject an empty id before reaching the handler', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            // Act & Assert
            await expect(
                privateEntrepreneurServiceClient.getFopClosureServiceInfo({ id: '' }, clientCallOptions({ session })),
            ).rejects.toMatchObject({
                message: expect.stringContaining('validation'),
            })
        })
    })
})

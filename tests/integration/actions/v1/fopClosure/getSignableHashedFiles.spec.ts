import { randomUUID } from 'node:crypto'

import { CallOptions, clientCallOptions } from '@diia-inhouse/diia-app'

import { AuthServiceClient } from '@diia-inhouse/auth-service-client'
import { Types } from '@diia-inhouse/db'
import { DiiaSignaturePrivateClient, SignAlgo } from '@diia-inhouse/diia-signature-service-client'
import { ApiError } from '@diia-inhouse/errors'
import { FileClient } from '@diia-inhouse/file-service-client'
import { RedlockService } from '@diia-inhouse/redis'
import TestKit from '@diia-inhouse/test'
import { AppUserActionHeaders, DurationMs, HashedFile, HttpStatusCode, UserSession, grpcMetadataKeys } from '@diia-inhouse/types'
import { UserServiceClient } from '@diia-inhouse/user-service-client'

import GetSignableHashedFilesAction from '#actions/v1/fopClosure/getSignableHashedFiles.js'
import { ActionResult } from '#actions/v1/fopClosure/getSignableHashedFiles.types.js'

import { AuthMethods, AuthSchemaCodes } from '#services/auth.types.js'
import { ProcessCodes } from '#services/fopClosure/fopClosure.types.js'

import EdrProvider from '#providers/edr/index.js'
import { EdrCheckSubjectAutoStopErrorCodes } from '#providers/edr/types.js'

import { FopClosureApplication, FopClosureApplicationStatuses } from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { dbUtils, findApplication } from '#tests/utils/dbUtils.js'
import { getApp } from '#tests/utils/getApp.js'
import { withSkippedSignatureVerification } from '#tests/utils/signatureVerification.js'

import { AppConfig } from '#configs/config.types.js'
import { PrivateEntrepreneurServicePublicClient } from '#generated/index.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'

const applicationFileContent = Buffer.from('%PDF-1.7 fop-closure application')
const applicationNotFoundMessage = 'Application not found'
const fileNotFoundMessage = 'Application file not found'
const diiaSignatureErrorMessage = 'Diia Signature is unavailable'
const applicationFileId = 'application-pdf-file-id'
const fileHash = 'application-file-hash'
const operationDataHash = 'operation-data-hash'
const phoneNumber = '+380672222222'
const email = 'applicant@example.com'
const rfId = 1234567
const previousRfId = 7654321
const applicationLockTtlMs = DurationMs.Second * 30

function getApplicationData(session: UserSession, overrides: Partial<ApplicationData> = {}): ApplicationData {
    const { lName, fName, mName, itn, phoneNumber: sessionPhoneNumber, email: sessionEmail } = session.user

    return {
        lastName: lName,
        firstName: fName,
        middleName: mName,
        rnokpp: itn,
        phoneNumber: sessionPhoneNumber,
        email: sessionEmail,
        ...overrides,
    }
}

const getCallOptions = (session: UserSession, headers: AppUserActionHeaders): CallOptions => {
    const { mobileUid, platformType, platformVersion, appVersion } = headers
    const callOptions = clientCallOptions({ session })

    callOptions.metadata
        ?.set(grpcMetadataKeys.MOBILE_UID, mobileUid)
        .set(grpcMetadataKeys.PLATFORM_TYPE, platformType)
        .set(grpcMetadataKeys.PLATFORM_VERSION, platformVersion)
        .set(grpcMetadataKeys.APP_VERSION, appVersion)

    return callOptions
}

describe(`Action ${GetSignableHashedFilesAction.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let privateEntrepreneurServiceClient: PrivateEntrepreneurServicePublicClient
    let fopClosureApplicationDataRepository: FopClosureApplicationDataRepository
    let authServicePrivateClient: AuthServiceClient
    let diiaSignaturePrivateClient: DiiaSignaturePrivateClient
    let userServiceClient: UserServiceClient
    let fileClient: FileClient
    let edrProvider: EdrProvider
    let config: AppConfig
    let redlock: RedlockService
    let testKit: TestKit
    let cleanupIds: string[] = []
    let cleanupDataIds: Types.ObjectId[] = []

    beforeAll(async () => {
        app = await getApp()
        testKit = app.container.resolve('testKit')
        redlock = app.container.resolve<RedlockService>('redlock')
        privateEntrepreneurServiceClient = app.container.resolve('privateEntrepreneurServiceClient')
        fopClosureApplicationDataRepository = app.container.resolve<FopClosureApplicationDataRepository>(
            'fopClosureApplicationDataRepository',
        )
        authServicePrivateClient = app.container.resolve<AuthServiceClient>('authServicePrivateClient')
        diiaSignaturePrivateClient = app.container.resolve<DiiaSignaturePrivateClient>('diiaSignaturePrivateClient')
        userServiceClient = app.container.resolve<UserServiceClient>('userServiceClient')
        fileClient = app.container.resolve<FileClient>('fileClient')
        edrProvider = app.container.resolve<EdrProvider>('edrProvider')
        config = app.container.resolve<AppConfig>('config')
    })

    beforeEach(() => {
        cleanupIds = []
        cleanupDataIds = []
        vi.spyOn(userServiceClient, 'hasDocuments').mockResolvedValue({ hasDocuments: true, missingDocuments: [] })
        vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValue({ rfId, errors: [] })
        vi.spyOn(authServicePrivateClient, 'verifyUserAuthStepSuccessfulV2').mockResolvedValue({})
        vi.spyOn(authServicePrivateClient, 'completeUserAuthStepsV2').mockResolvedValue({})
        vi.spyOn(fileClient, 'downloadFileV3').mockResolvedValue({ content: applicationFileContent })
        vi.spyOn(diiaSignaturePrivateClient, 'hashFilesToSignV3')
    })

    afterEach(async () => {
        await dbUtils(app).fopClosureApplication.cleanupBy('applicationId', cleanupIds)
        await Promise.all(cleanupDataIds.map(async (dataId) => await fopClosureApplicationDataRepository.remove(dataId)))
    })

    const getApplicationFileName = (applicationId: string): string =>
        `${config.fopClosure.application.applicationFileName}-${applicationId}.pdf`

    const getOperationDataFileName = (applicationId: string): string =>
        `${config.fopClosure.application.applicationFileName}-${applicationId}.json`

    const getHashedOperationData = (): unknown => {
        const request = vi.mocked(diiaSignaturePrivateClient.hashFilesToSignV3).mock.calls[0]?.[0]
        const operationDataFile = request?.files?.[1]?.file ?? ''

        return JSON.parse(Buffer.from(operationDataFile, 'base64').toString())
    }

    const getDefaultSignatureRequest = (): Record<string, unknown> => {
        const {
            publicServiceCode,
            signature: { documents, recipient },
        } = config.fopClosure

        return { signAlgo: SignAlgo.DSTU4145_DSTU7564, publicService: publicServiceCode, documents, recipient }
    }

    const mockHashedFiles = (applicationId: string): HashedFile[] => {
        const fileName = getApplicationFileName(applicationId)
        const operationDataFileName = getOperationDataFileName(applicationId)

        vi.spyOn(diiaSignaturePrivateClient, 'hashFilesToSignV3').mockResolvedValueOnce({
            hashedFiles: [
                { name: fileName, hash: fileHash },
                { name: operationDataFileName, hash: operationDataHash },
            ],
        })

        return [
            { fileName, fileHash },
            { fileName: operationDataFileName, fileHash: operationDataHash },
        ]
    }

    const seedDraft = async (
        session: UserSession,
        dataOverrides: Partial<ApplicationData> = {},
        overrides: Partial<FopClosureApplication> = {},
    ): Promise<FopClosureApplication> => {
        const dataId = await fopClosureApplicationDataRepository.create(getApplicationData(session, dataOverrides))

        cleanupDataIds.push(dataId)

        const seeded = await dbUtils(app).fopClosureApplication.seed.save({
            userIdentifier: session.user.identifier,
            status: FopClosureApplicationStatuses.SignatureAwaiting,
            dataId,
            applicationFileId,
            rfId: previousRfId,
            ...overrides,
        })

        cleanupIds.push(seeded.applicationId)

        return seeded
    }

    const getSignableHashedFiles = async (
        session: UserSession,
        headers: AppUserActionHeaders,
        applicationId: string,
        processId: string = randomUUID(),
        nfc = true,
    ): Promise<ActionResult> =>
        await privateEntrepreneurServiceClient.getFopClosureSignableHashedFiles(
            { applicationId, processId, nfc },
            getCallOptions(session, headers),
        )

    describe('hashing', () => {
        it('should hash the application PDF and the operation data, store and return the hashes with the sign algorithm', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()
            const { identifier: userIdentifier } = session.user
            const processId = randomUUID()

            const draft = await seedDraft(session, { phoneNumber, email })
            const { applicationId } = draft
            const fileName = getApplicationFileName(applicationId)
            const operationDataFileName = getOperationDataFileName(applicationId)
            const expectedHashedFiles: HashedFile[] = [
                { fileName, fileHash },
                { fileName: operationDataFileName, fileHash: operationDataHash },
            ]

            vi.spyOn(diiaSignaturePrivateClient, 'hashFilesToSignV3').mockResolvedValueOnce({
                hashedFiles: [
                    { name: fileName, hash: fileHash },
                    { name: operationDataFileName, hash: operationDataHash },
                ],
            })

            // Act
            const result = await getSignableHashedFiles(session, headers, applicationId, processId)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: expectedHashedFiles, signAlgo: SignAlgo.DSTU4145_DSTU7564 })
            expect((await fopClosureApplicationDataRepository.getSafe(draft.dataId!))?.hashedFiles).toEqual<HashedFile[]>(
                expectedHashedFiles,
            )
            expect((await findApplication(applicationId))?.rfId).toBe(rfId)
            expect(edrProvider.checkSubjectAutoStop).toHaveBeenCalledExactlyOnceWith(session.user.itn)
            expect(authServicePrivateClient.verifyUserAuthStepSuccessfulV2).toHaveBeenCalledExactlyOnceWith({
                processId,
                mobileUid: headers.mobileUid,
                userIdentifier,
                schemaCode: AuthSchemaCodes.DiiaIdSigning,
            })
            expect(authServicePrivateClient.completeUserAuthStepsV2).toHaveBeenCalledExactlyOnceWith({
                processId,
                mobileUid: headers.mobileUid,
                userIdentifier,
                schemaCode: AuthSchemaCodes.DiiaIdSigning,
            })
            expect(fileClient.downloadFileV3).toHaveBeenCalledExactlyOnceWith({ id: applicationFileId })
            expect(diiaSignaturePrivateClient.hashFilesToSignV3).toHaveBeenCalledExactlyOnceWith({
                ...getDefaultSignatureRequest(),
                applicationId,
                files: [
                    { name: fileName, file: applicationFileContent.toString('base64'), isRequireInternalSign: true },
                    { name: operationDataFileName, file: expect.any(String), isRequireInternalSign: true },
                ],
                user: {
                    identifier: userIdentifier,
                    mobileUid: headers.mobileUid,
                    platformType: headers.platformType,
                    platformVersion: headers.platformVersion,
                },
            })
        })

        it('should give the registry operation data with the applicant name and contacts to sign', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session, {
                lastName: 'Lastname',
                firstName: 'Firstname',
                middleName: 'Middlename',
                phoneNumber,
                email,
            })

            mockHashedFiles(draft.applicationId)

            // Act
            await getSignableHashedFiles(session, headers, draft.applicationId)

            // Assert
            expect(getHashedOperationData()).toEqual({
                name: 'person',
                objects: [
                    {
                        name: 'person.applicant',
                        objects: [],
                        attributes: {
                            applicantType: 47,
                            pdSurname: 'Lastname',
                            pdName: 'Firstname',
                            pdParentName: 'Middlename',
                            appPhone: '+38(067)-222-22-22',
                            appEmail: email,
                        },
                        opId: null,
                    },
                    { name: 'person.sendDocumentsGroup', objects: [], attributes: { sendDocumentsTable: 2 }, opId: null },
                ],
                attributes: {},
                opId: null,
            })
        })

        it('should give the registry an empty parent name when the applicant has none', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session, { middleName: undefined, phoneNumber, email })

            mockHashedFiles(draft.applicationId)

            // Act
            await getSignableHashedFiles(session, headers, draft.applicationId)

            // Assert
            expect(getHashedOperationData()).toMatchObject({
                objects: [{ name: 'person.applicant', attributes: { pdParentName: null } }, { name: 'person.sendDocumentsGroup' }],
            })
        })
    })

    describe('repeated signing', () => {
        it('should hash the files again and replace the stored hashes', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session, { hashedFiles: [{ fileName: 'stored-application.pdf', fileHash: 'stored-hash' }] })
            const { applicationId } = draft
            const expectedHashedFiles = mockHashedFiles(applicationId)

            // Act
            const result = await getSignableHashedFiles(session, headers, applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: expectedHashedFiles, signAlgo: SignAlgo.DSTU4145_DSTU7564 })
            expect((await fopClosureApplicationDataRepository.getSafe(draft.dataId!))?.hashedFiles).toEqual<HashedFile[]>(
                expectedHashedFiles,
            )
            expect(fileClient.downloadFileV3).toHaveBeenCalledExactlyOnceWith({ id: applicationFileId })
            expect(diiaSignaturePrivateClient.hashFilesToSignV3).toHaveBeenCalledOnce()
            expect(authServicePrivateClient.completeUserAuthStepsV2).toHaveBeenCalledOnce()
        })
    })

    describe('lock', () => {
        it('should return the hashes under the application lock shared with the contacts and the signature', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)

            mockHashedFiles(draft.applicationId)
            vi.spyOn(redlock, 'lock')

            // Act
            await getSignableHashedFiles(session, headers, draft.applicationId)

            // Assert
            expect(redlock.lock).toHaveBeenCalledExactlyOnceWith(`fop_closure_application_${draft.applicationId}`, applicationLockTtlMs)
        })
    })

    describe('skip signature verification', () => {
        it('should store a mock hash without auth steps and signature service calls', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)
            const { applicationId } = draft
            const expectedHashedFiles: HashedFile[] = [
                { fileName: getApplicationFileName(applicationId), fileHash: 'mockHash' },
                { fileName: getOperationDataFileName(applicationId), fileHash: 'mockHash' },
            ]

            // Act
            const result = await withSkippedSignatureVerification(
                config,
                async () => await getSignableHashedFiles(session, headers, applicationId),
            )

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: expectedHashedFiles, signAlgo: SignAlgo.DSTU4145_DSTU7564 })
            expect((await fopClosureApplicationDataRepository.getSafe(draft.dataId!))?.hashedFiles).toEqual<HashedFile[]>(
                expectedHashedFiles,
            )
            expect(authServicePrivateClient.verifyUserAuthStepSuccessfulV2).not.toHaveBeenCalled()
            expect(authServicePrivateClient.completeUserAuthStepsV2).not.toHaveBeenCalled()
            expect(diiaSignaturePrivateClient.hashFilesToSignV3).not.toHaveBeenCalled()
        })
    })

    describe('registry refusal', () => {
        it(`should return ${ProcessCodes.EdrRegistryUnavailable} processCode without hashes when the registry is unavailable`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockRejectedValueOnce(new Error('EDR is unavailable'))

            // Act
            const result = await getSignableHashedFiles(session, headers, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: [], processCode: ProcessCodes.EdrRegistryUnavailable })
            expect((await findApplication(draft.applicationId))?.rfId).toBe(previousRfId)
            expect(fileClient.downloadFileV3).not.toHaveBeenCalled()
            expect(diiaSignaturePrivateClient.hashFilesToSignV3).not.toHaveBeenCalled()
            expect(authServicePrivateClient.completeUserAuthStepsV2).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.EdrSubjectNotFound} processCode without hashes when the registry returns neither rfId nor errors`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValueOnce({ errors: [] })

            // Act
            const result = await getSignableHashedFiles(session, headers, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: [], processCode: ProcessCodes.EdrSubjectNotFound })
        })

        it(`should return ${ProcessCodes.EdrSubjectNotFoundByParameters} processCode without hashes when the registry has no subject`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValueOnce({
                errors: [{ code: EdrCheckSubjectAutoStopErrorCodes.SubjectNotFound, reason: 'EDR refusal' }],
            })

            // Act
            const result = await getSignableHashedFiles(session, headers, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: [], processCode: ProcessCodes.EdrSubjectNotFoundByParameters })
        })

        it(`should return ${ProcessCodes.EdrRegistrationActionsBanned} processCode for the registry refusal and keep the stored hashes`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()
            const hashedFiles: HashedFile[] = [{ fileName: 'stored-application.pdf', fileHash }]

            const draft = await seedDraft(session, { hashedFiles })

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValueOnce({
                errors: [{ code: EdrCheckSubjectAutoStopErrorCodes.RegistrationActionsBanned, reason: 'EDR refusal reason' }],
            })

            // Act
            const result = await getSignableHashedFiles(session, headers, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: [], processCode: ProcessCodes.EdrRegistrationActionsBanned })
            expect((await fopClosureApplicationDataRepository.getSafe(draft.dataId!))?.hashedFiles).toEqual(hashedFiles)
            expect(diiaSignaturePrivateClient.hashFilesToSignV3).not.toHaveBeenCalled()
            expect(authServicePrivateClient.completeUserAuthStepsV2).not.toHaveBeenCalled()
        })
    })

    describe('restrictions', () => {
        it(`should return ${ProcessCodes.RnokppNotVerified} processCode without reaching the registry when user has no verified taxpayer card`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)

            vi.spyOn(userServiceClient, 'hasDocuments').mockResolvedValueOnce({ hasDocuments: false, missingDocuments: [] })

            // Act
            const result = await getSignableHashedFiles(session, headers, draft.applicationId, randomUUID(), false)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: [], processCode: ProcessCodes.RnokppNotVerified })
            expect(userServiceClient.hasDocuments).toHaveBeenCalledOnce()
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
            expect(diiaSignaturePrivateClient.hashFilesToSignV3).not.toHaveBeenCalled()
            expect(authServicePrivateClient.completeUserAuthStepsV2).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.MissingIdentityDocuments} processCode without reaching the registry when user has no identity document`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)

            vi.spyOn(userServiceClient, 'hasDocuments')
                .mockResolvedValueOnce({ hasDocuments: true, missingDocuments: [] })
                .mockResolvedValueOnce({ hasDocuments: false, missingDocuments: [] })
            const diiaIdSpy = vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2')

            // Act
            const result = await getSignableHashedFiles(session, headers, draft.applicationId, randomUUID(), false)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: [], processCode: ProcessCodes.MissingIdentityDocuments })
            expect(diiaIdSpy).not.toHaveBeenCalled()
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.MissingNfc} processCode without reaching the registry when the device has no NFC and the scheme requires it`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)

            vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2').mockResolvedValueOnce({ hasDiiaIdIdentifierResult: true })
            vi.spyOn(authServicePrivateClient, 'hasAuthSchemaActiveMethod').mockResolvedValueOnce({ active: true })

            // Act
            const result = await getSignableHashedFiles(session, headers, draft.applicationId, randomUUID(), false)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: [], processCode: ProcessCodes.MissingNfc })
            expect(authServicePrivateClient.hasAuthSchemaActiveMethod).toHaveBeenCalledWith({
                code: AuthSchemaCodes.DiiaIdSigning,
                method: AuthMethods.Nfc,
            })
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.MissingNfc} processCode when the app does not pass nfc and the scheme requires NFC`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)

            vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2').mockResolvedValueOnce({ hasDiiaIdIdentifierResult: true })
            vi.spyOn(authServicePrivateClient, 'hasAuthSchemaActiveMethod').mockResolvedValueOnce({ active: true })

            // Act
            const result = await privateEntrepreneurServiceClient.getFopClosureSignableHashedFiles(
                { applicationId: draft.applicationId, processId: randomUUID() },
                getCallOptions(session, headers),
            )

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: [], processCode: ProcessCodes.MissingNfc })
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
        })

        it('should skip the Diia signature check when the device supports NFC', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)
            const hashedFiles = mockHashedFiles(draft.applicationId)

            const diiaIdSpy = vi.spyOn(diiaSignaturePrivateClient, 'hasDiiaIdIdentifierV2')

            // Act
            const result = await getSignableHashedFiles(session, headers, draft.applicationId, randomUUID(), true)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles, signAlgo: SignAlgo.DSTU4145_DSTU7564 })
            expect(diiaIdSpy).not.toHaveBeenCalled()
        })
    })

    describe('status changed', () => {
        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode without hashes once the application is ${FopClosureApplicationStatuses.Sending}`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const application = await seedDraft(session, {}, { status: FopClosureApplicationStatuses.Sending })

            // Act
            const result = await getSignableHashedFiles(session, headers, application.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: [], processCode: ProcessCodes.ApplicationStatusChanged })
            expect(userServiceClient.hasDocuments).not.toHaveBeenCalled()
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
            expect(authServicePrivateClient.completeUserAuthStepsV2).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode without hashes for a draft whose contacts are not confirmed yet`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session, {}, { status: FopClosureApplicationStatuses.Draft, applicationFileId: undefined })

            // Act
            const result = await getSignableHashedFiles(session, headers, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: [], processCode: ProcessCodes.ApplicationStatusChanged })
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
            expect(diiaSignaturePrivateClient.hashFilesToSignV3).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode without hashes when the draft is cancelled during the registry check`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)
            const { applicationId } = draft

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockImplementationOnce(async () => {
                await dbUtils(app).fopClosureApplication.updateBy('applicationId', [applicationId], {
                    status: FopClosureApplicationStatuses.Cancelled,
                })

                return { rfId, errors: [] }
            })

            // Act
            const result = await getSignableHashedFiles(session, headers, applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ hashedFiles: [], processCode: ProcessCodes.ApplicationStatusChanged })
            expect((await findApplication(applicationId))?.rfId).toBe(previousRfId)
            expect(diiaSignaturePrivateClient.hashFilesToSignV3).not.toHaveBeenCalled()
            expect(authServicePrivateClient.completeUserAuthStepsV2).not.toHaveBeenCalled()
        })
    })

    describe('errors', () => {
        it('should throw and not reach the registry when the auth step is not confirmed', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session)

            vi.spyOn(authServicePrivateClient, 'verifyUserAuthStepSuccessfulV2').mockRejectedValueOnce(
                new ApiError('Auth step is not verified', HttpStatusCode.FORBIDDEN),
            )

            // Act & Assert
            await expect(getSignableHashedFiles(session, headers, draft.applicationId)).rejects.toMatchObject({
                code: HttpStatusCode.FORBIDDEN,
                message: expect.stringContaining('Auth step is not verified'),
            })
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
            expect(diiaSignaturePrivateClient.hashFilesToSignV3).not.toHaveBeenCalled()
            expect(authServicePrivateClient.completeUserAuthStepsV2).not.toHaveBeenCalled()
        })

        it('should not hash a draft that belongs to another user', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const otherSession = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(otherSession)

            // Act & Assert
            await expect(getSignableHashedFiles(session, headers, draft.applicationId)).rejects.toMatchObject({
                message: expect.stringContaining(applicationNotFoundMessage),
            })
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
        })

        it('should throw when the application awaiting signature has no PDF', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedDraft(session, {}, { applicationFileId: undefined })

            // Act & Assert
            await expect(getSignableHashedFiles(session, headers, draft.applicationId)).rejects.toMatchObject({
                message: expect.stringContaining(fileNotFoundMessage),
            })
            expect(diiaSignaturePrivateClient.hashFilesToSignV3).not.toHaveBeenCalled()
        })

        it('should throw, keep the stored hashes and leave the auth step open when Diia Signature fails to hash the files', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()
            const hashedFiles: HashedFile[] = [{ fileName: 'stored-application.pdf', fileHash }]

            const draft = await seedDraft(session, { hashedFiles })

            vi.spyOn(diiaSignaturePrivateClient, 'hashFilesToSignV3').mockRejectedValueOnce(
                new ApiError(diiaSignatureErrorMessage, HttpStatusCode.SERVICE_UNAVAILABLE),
            )

            // Act & Assert
            await expect(getSignableHashedFiles(session, headers, draft.applicationId)).rejects.toMatchObject({
                message: expect.stringContaining(diiaSignatureErrorMessage),
            })
            expect(diiaSignaturePrivateClient.hashFilesToSignV3).toHaveBeenCalledOnce()
            expect((await fopClosureApplicationDataRepository.getSafe(draft.dataId!))?.hashedFiles).toEqual(hashedFiles)
            expect(authServicePrivateClient.completeUserAuthStepsV2).not.toHaveBeenCalled()
        })

        it.each([
            { field: 'applicationId', params: { applicationId: '', processId: randomUUID() } },
            { field: 'processId', params: { applicationId: randomUUID(), processId: '' } },
        ])('should reject an empty $field before reaching the handler', async ({ params }) => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            // Act & Assert
            await expect(
                privateEntrepreneurServiceClient.getFopClosureSignableHashedFiles(params, getCallOptions(session, headers)),
            ).rejects.toMatchObject({
                message: expect.stringContaining('validation'),
            })
            expect(authServicePrivateClient.verifyUserAuthStepSuccessfulV2).not.toHaveBeenCalled()
        })
    })
})

import { clientCallOptions } from '@diia-inhouse/diia-app'

import { Types } from '@diia-inhouse/db'
import { DocumentsServiceClient } from '@diia-inhouse/documents-service-client'
import { SupergenClient } from '@diia-inhouse/super-gen-client'
import TestKit from '@diia-inhouse/test'
import { HttpStatusCode, UserSession } from '@diia-inhouse/types'
import { UserServiceClient } from '@diia-inhouse/user-service-client'

import GetConfirmationScreenAction from '#actions/v1/fopClosure/getConfirmationScreen.js'
import { ActionResult } from '#actions/v1/fopClosure/getConfirmationScreen.types.js'

import { ProcessCodes } from '#services/fopClosure/fopClosure.types.js'

import EdrProvider from '#providers/edr/index.js'
import { EdrCheckSubjectAutoStopErrorCodes } from '#providers/edr/types.js'

import { FopClosureApplication, FopClosureApplicationStatuses } from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { getDocumentsToProcessResponse } from '#tests/mocks/documents.js'
import { dbUtils, findApplication } from '#tests/utils/dbUtils.js'
import {
    getExpectedClosedTopGroup,
    getExpectedConfirmationBottomGroup,
    getExpectedContactsBlock,
    getExpectedPersonalDataBlock,
    getExpectedTitleCentralizedMlc,
} from '#tests/utils/designSystem/fopClosure.js'
import { getExpectedProcessCodeView } from '#tests/utils/designSystem/shared.js'
import { getApp } from '#tests/utils/getApp.js'

import { PrivateEntrepreneurServicePublicClient } from '#generated/index.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'

const applicationNotFoundMessage = 'Application not found'
const dataNotFoundMessage = 'Application data not found'
const applicationFileId = 'application-pdf-file-id'
const storedPhoneNumber = '+380950050505'
const storedEmail = 'applicant@example.com'
const storedApplicationData: ApplicationData = {
    lastName: 'Datalastname',
    firstName: 'Datafirstname',
    middleName: 'Datamiddlename',
    rnokpp: '0987654321',
    phoneNumber: storedPhoneNumber,
    email: storedEmail,
}

function getApplicationData(session: UserSession, overrides: Partial<ApplicationData> = {}): ApplicationData {
    const { lName, fName, mName, itn, phoneNumber, email } = session.user

    return { lastName: lName, firstName: fName, middleName: mName, rnokpp: itn, phoneNumber, email, ...overrides }
}

describe(`Action ${GetConfirmationScreenAction.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let privateEntrepreneurServiceClient: PrivateEntrepreneurServicePublicClient
    let fopClosureApplicationDataRepository: FopClosureApplicationDataRepository
    let supergenClient: SupergenClient
    let userServiceClient: UserServiceClient
    let documentsServiceClient: DocumentsServiceClient
    let edrProvider: EdrProvider
    let testKit: TestKit
    let cleanupIds: string[] = []
    let cleanupDataIds: Types.ObjectId[] = []

    beforeAll(async () => {
        app = await getApp()
        testKit = app.container.resolve('testKit')
        privateEntrepreneurServiceClient = app.container.resolve('privateEntrepreneurServiceClient')
        fopClosureApplicationDataRepository = app.container.resolve<FopClosureApplicationDataRepository>(
            'fopClosureApplicationDataRepository',
        )
        supergenClient = app.container.resolve<SupergenClient>('supergenClient')
        userServiceClient = app.container.resolve<UserServiceClient>('userServiceClient')
        documentsServiceClient = app.container.resolve<DocumentsServiceClient>('documentsServiceClient')
        edrProvider = app.container.resolve<EdrProvider>('edrProvider')
    })

    beforeEach(() => {
        cleanupIds = []
        cleanupDataIds = []
        vi.spyOn(userServiceClient, 'hasDocuments').mockResolvedValue({ hasDocuments: true, missingDocuments: [] })
        vi.spyOn(documentsServiceClient, 'getDocumentsToProcess').mockResolvedValue(
            getDocumentsToProcessResponse({ internalPassport: [{}] }),
        )
        vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValue({ rfId: 1234567, errors: [] })
    })

    afterEach(async () => {
        await dbUtils(app).fopClosureApplication.cleanupBy('applicationId', cleanupIds)
        await Promise.all(cleanupDataIds.map(async (dataId) => await fopClosureApplicationDataRepository.remove(dataId)))
    })

    const seed = async (userIdentifier: string, overrides: Partial<FopClosureApplication> = {}): Promise<FopClosureApplication> => {
        const seeded = await dbUtils(app).fopClosureApplication.seed.save({
            userIdentifier,
            status: FopClosureApplicationStatuses.SignatureAwaiting,
            applicationFileId,
            ...overrides,
        })

        cleanupIds.push(seeded.applicationId)

        return seeded
    }

    const seedDraft = async (
        userIdentifier: string,
        data: ApplicationData,
        overrides: Partial<FopClosureApplication> = {},
    ): Promise<FopClosureApplication> => {
        const dataId = await fopClosureApplicationDataRepository.create(data)

        cleanupDataIds.push(dataId)

        return await seed(userIdentifier, { dataId, ...overrides })
    }

    const getConfirmationScreen = async (session: UserSession, applicationId: string): Promise<ActionResult> =>
        await privateEntrepreneurServiceClient.getFopClosureConfirmationScreen({ applicationId }, clientCallOptions({ session }))

    describe('personal data', () => {
        it('should render both blocks with the stored application data instead of the session', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, storedApplicationData)

            // Act
            const result = await getConfirmationScreen(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({
                topGroup: getExpectedClosedTopGroup(),
                body: [
                    getExpectedTitleCentralizedMlc(),
                    getExpectedPersonalDataBlock('Datalastname Datafirstname Datamiddlename', storedApplicationData.rnokpp),
                    getExpectedContactsBlock(storedPhoneNumber, storedEmail),
                ],
                centeredBody: [],
                bottomGroup: getExpectedConfirmationBottomGroup(),
            })
        })

        it('should join the full name without a trailing space when the middle name is missing', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const { lName, fName, itn } = session.user

            const draft = await seedDraft(session.user.identifier, getApplicationData(session, { middleName: undefined }))

            // Act
            const result = await getConfirmationScreen(session, draft.applicationId)

            // Assert
            expect(result.body).toContainEqual(getExpectedPersonalDataBlock(`${lName} ${fName}`, itn))
        })

        it('should only read the application: the PDF is formed on «Далі» of the contacts screen', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            vi.spyOn(supergenClient, 'createPdf')

            const application = await seedDraft(session.user.identifier, getApplicationData(session))

            // Act
            await getConfirmationScreen(session, application.applicationId)

            // Assert
            expect(supergenClient.createPdf).not.toHaveBeenCalled()
            expect(await findApplication(application.applicationId)).toMatchObject({
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                applicationFileId,
            })
        })
    })

    describe('checks before the screen', () => {
        it('should check the documents and the registration action by the stored rnokpp', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, storedApplicationData)

            // Act
            await getConfirmationScreen(session, draft.applicationId)

            // Assert
            expect(userServiceClient.hasDocuments).toHaveBeenCalledOnce()
            expect(documentsServiceClient.getDocumentsToProcess).toHaveBeenCalledOnce()
            expect(edrProvider.checkSubjectAutoStop).toHaveBeenCalledExactlyOnceWith(storedApplicationData.rnokpp)
        })

        it('should update the rfId of the application with the one from the registry', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session), { rfId: 1111111 })

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValueOnce({ rfId: 2222222, errors: [] })

            // Act
            await getConfirmationScreen(session, draft.applicationId)

            // Assert
            expect(await findApplication(draft.applicationId)).toMatchObject({
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                rfId: 2222222,
            })
        })

        it(`should return ${ProcessCodes.RnokppNotVerified} processCode without reaching the registry when user has no verified taxpayer card`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session))

            vi.spyOn(userServiceClient, 'hasDocuments').mockResolvedValueOnce({ hasDocuments: false, missingDocuments: [] })

            // Act
            const result = await getConfirmationScreen(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.RnokppNotVerified))
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.MissingIdentityDocuments} processCode without reaching the registry when user has no identity document`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session))

            vi.spyOn(documentsServiceClient, 'getDocumentsToProcess').mockResolvedValueOnce(
                getDocumentsToProcessResponse({ internalPassport: [] }),
            )

            // Act
            const result = await getConfirmationScreen(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.MissingIdentityDocuments))
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.DemographicRegistryUnavailable} processCode without reaching the registry when the identity documents registry is unavailable`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session))

            vi.spyOn(documentsServiceClient, 'getDocumentsToProcess').mockResolvedValueOnce(
                getDocumentsToProcessResponse({ internalPassport: [] }, HttpStatusCode.INTERNAL_SERVER_ERROR),
            )

            // Act
            const result = await getConfirmationScreen(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.DemographicRegistryUnavailable))
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.EdrRegistryUnavailable} processCode when the registry is unavailable`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session))

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockRejectedValueOnce(new Error('EDR is unavailable'))

            // Act
            const result = await getConfirmationScreen(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.EdrRegistryUnavailable))
        })

        it(`should return ${ProcessCodes.EdrRegistryUnavailable} processCode and keep the rfId when the registry returns neither rfId nor errors`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session), { rfId: 1111111 })

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValueOnce({ rfId: null, errors: [] })

            // Act
            const result = await getConfirmationScreen(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.EdrRegistryUnavailable))
            expect(await findApplication(draft.applicationId)).toMatchObject({
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                rfId: 1111111,
            })
        })

        it(`should return ${ProcessCodes.EdrRegistrationActionsBanned} processCode when the registry refuses the registration action`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session), { rfId: 1111111 })

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValueOnce({
                errors: [{ code: EdrCheckSubjectAutoStopErrorCodes.RegistrationActionsBanned, reason: 'EDR refusal' }],
            })

            // Act
            const result = await getConfirmationScreen(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.EdrRegistrationActionsBanned))
            expect(await findApplication(draft.applicationId)).toMatchObject({
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                rfId: 1111111,
            })
        })

        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode when the application is cancelled during the registry check`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session), { rfId: 1111111 })
            const { applicationId } = draft

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockImplementationOnce(async () => {
                await dbUtils(app).fopClosureApplication.updateBy('applicationId', [applicationId], {
                    status: FopClosureApplicationStatuses.Cancelled,
                })

                return { rfId: 2222222, errors: [] }
            })

            // Act
            const result = await getConfirmationScreen(session, applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.ApplicationStatusChanged))
            expect((await findApplication(applicationId))?.rfId).toBe(1111111)
        })
    })

    describe('access', () => {
        it('should not return a draft that belongs to another user', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const otherSession = testKit.session.getUserSession()

            const draft = await seedDraft(otherSession.user.identifier, getApplicationData(otherSession))

            // Act & Assert
            await expect(getConfirmationScreen(session, draft.applicationId)).rejects.toMatchObject({
                message: expect.stringContaining(applicationNotFoundMessage),
            })
        })

        it('should reject an unknown applicationId', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            // Act & Assert
            await expect(getConfirmationScreen(session, '00000000-0000-0000-0000-000000000000')).rejects.toMatchObject({
                message: expect.stringContaining(applicationNotFoundMessage),
            })
        })

        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode once the application is no longer a draft`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const application = await seedDraft(session.user.identifier, getApplicationData(session), {
                status: FopClosureApplicationStatuses.Sending,
            })

            // Act
            const result = await getConfirmationScreen(session, application.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.ApplicationStatusChanged))
            expect(userServiceClient.hasDocuments).not.toHaveBeenCalled()
            expect(documentsServiceClient.getDocumentsToProcess).not.toHaveBeenCalled()
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode for a draft without confirmed contacts`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session), {
                status: FopClosureApplicationStatuses.Draft,
                applicationFileId: undefined,
            })

            // Act
            const result = await getConfirmationScreen(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.ApplicationStatusChanged))
        })

        it('should reject a draft without the application data', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seed(session.user.identifier)

            // Act & Assert
            await expect(getConfirmationScreen(session, draft.applicationId)).rejects.toMatchObject({
                message: expect.stringContaining(dataNotFoundMessage),
            })
        })

        it('should reject an empty applicationId before reaching the handler', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            // Act & Assert
            await expect(getConfirmationScreen(session, '')).rejects.toMatchObject({
                message: expect.stringContaining('validation'),
            })
        })
    })
})

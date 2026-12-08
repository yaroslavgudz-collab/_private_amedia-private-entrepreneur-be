import { DeepMockProxy } from 'vitest-mock-extended'

import { clientCallOptions } from '@diia-inhouse/diia-app'

import { Types } from '@diia-inhouse/db'
import { ExternalCommunicator } from '@diia-inhouse/diia-queue'
import TestKit from '@diia-inhouse/test'
import { UserSession } from '@diia-inhouse/types'
import { TemporalClient } from '@diia-inhouse/workflow/client'

import CreateApplicationAction from '#actions/v1/fopClosure/createApplication.js'
import { ActionResult } from '#actions/v1/fopClosure/createApplication.types.js'

import { NextSteps, ProcessCodes } from '#services/fopClosure/fopClosure.types.js'

import EdrProvider from '#providers/edr/index.js'
import { CheckSubjectAutoStopResponse, EdrCheckSubjectAutoStopErrorCodes, EdrRegistrationMessage } from '#providers/edr/types.js'

import { FopClosureApplication, FopClosureApplicationStatus, FopClosureApplicationStatuses } from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { dbUtils, findApplicationsByUser } from '#tests/utils/dbUtils.js'
import { getApp } from '#tests/utils/getApp.js'

import { AppConfig } from '#configs/config.types.js'
import { ExternalEvents } from '#configs/queue.types.js'
import { PrivateEntrepreneurServicePublicClient } from '#generated/index.js'
import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'
import { FopClosureApplicationWorkflow, processFopClosureApplicationWorkflow } from '#worker/workflows/fopClosure/fopClosureApplication.js'

const databaseErrorMessage = 'Database is unavailable'
const temporalErrorMessage = 'Temporal is unavailable'
const rfId = 1234567
const previousRfId = 7654321

function getEdrError(code: number): EdrRegistrationMessage {
    return { code, reason: `EDR refusal ${code}` }
}

function getApplicationData(session: UserSession): ApplicationData {
    const { lName, fName, mName, itn, phoneNumber, email } = session.user

    return { lastName: lName, firstName: fName, middleName: mName, rnokpp: itn, phoneNumber, email }
}

describe(`Action ${CreateApplicationAction.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let privateEntrepreneurServiceClient: PrivateEntrepreneurServicePublicClient
    let fopClosureApplicationRepository: FopClosureApplicationRepository
    let fopClosureApplicationDataRepository: FopClosureApplicationDataRepository
    let edrProvider: EdrProvider
    let external: ExternalCommunicator
    let temporalClient: DeepMockProxy<TemporalClient>
    let config: AppConfig
    let testKit: TestKit
    let cleanupUserIdentifiers: string[] = []
    let cleanupDataIds: Types.ObjectId[] = []

    beforeAll(async () => {
        app = await getApp()
        testKit = app.container.resolve('testKit')
        privateEntrepreneurServiceClient = app.container.resolve('privateEntrepreneurServiceClient')
        fopClosureApplicationRepository = app.container.resolve<FopClosureApplicationRepository>('fopClosureApplicationRepository')
        fopClosureApplicationDataRepository = app.container.resolve<FopClosureApplicationDataRepository>(
            'fopClosureApplicationDataRepository',
        )
        edrProvider = app.container.resolve<EdrProvider>('edrProvider')
        external = app.container.resolve<ExternalCommunicator>('external')
        temporalClient = app.container.resolve('temporalClient') as DeepMockProxy<TemporalClient>
        config = app.container.resolve<AppConfig>('config')
    })

    beforeEach(() => {
        cleanupUserIdentifiers = []
        cleanupDataIds = []
        vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValue({ rfId, errors: [] })
    })

    afterEach(async () => {
        const removed = await dbUtils(app).fopClosureApplication.cleanupBy('userIdentifier', cleanupUserIdentifiers)
        const dataIds = [...cleanupDataIds, ...removed.flatMap(({ dataId }) => (dataId ? [dataId] : []))]

        await Promise.all(dataIds.map(async (dataId) => await fopClosureApplicationDataRepository.remove(dataId)))
    })

    const getSession = (): UserSession => {
        const session = testKit.session.getUserSession()

        cleanupUserIdentifiers.push(session.user.identifier)

        return session
    }

    const seed = async (session: UserSession, overrides: Partial<FopClosureApplication> = {}): Promise<FopClosureApplication> =>
        await dbUtils(app).fopClosureApplication.seed.save({ userIdentifier: session.user.identifier, ...overrides })

    const seedDraft = async (session: UserSession, overrides: Partial<FopClosureApplication> = {}): Promise<FopClosureApplication> => {
        const dataId = await fopClosureApplicationDataRepository.create(getApplicationData(session))

        cleanupDataIds.push(dataId)

        return await seed(session, {
            status: FopClosureApplicationStatuses.Draft,
            dataId,
            rfId: previousRfId,
            ...overrides,
        })
    }

    const spyOnCreatedData = (): (() => Promise<Types.ObjectId>) => {
        const createDataSpy = vi.spyOn(fopClosureApplicationDataRepository, 'create')

        return async () => {
            const createdDataId = await createDataSpy.mock.results[0].value

            cleanupDataIds.push(createdDataId)

            return createdDataId
        }
    }

    const createApplication = async (session: UserSession): Promise<ActionResult> =>
        await privateEntrepreneurServiceClient.createFopClosureApplication({}, clientCallOptions({ session }))

    const expectWorkflowStarted = (applicationId: string): void => {
        const { draftTtlMs, statusTimeExpiredMs, retryIntervalMs } = config.fopClosure.application

        expect(temporalClient.workflow.start).toHaveBeenCalledExactlyOnceWith(processFopClosureApplicationWorkflow, {
            args: [{ applicationId, draftTtlMs, statusTimeExpiredMs, retryIntervalMs }],
            workflowId: FopClosureApplicationWorkflow.getId(applicationId),
            taskQueue: config.temporal.taskQueue,
            workflowIdReusePolicy: 'REJECT_DUPLICATE',
        })
    }

    describe('creation', () => {
        it('should create a draft with the session data, start its workflow and lead to the contacts screen', async () => {
            // Arrange
            const session = getSession()

            // Act
            const result = await createApplication(session)

            // Assert
            const [draft] = await findApplicationsByUser(session.user.identifier)

            expect(result).toEqual<ActionResult>({ nextStep: NextSteps.ApplicationClosureContacts, applicationId: draft.applicationId })
            expect(draft).toMatchObject({ status: FopClosureApplicationStatuses.Draft, rfId })
            expect(draft.statusHistory).toEqual([
                { status: FopClosureApplicationStatuses.Draft, date: expect.any(Date), traceId: expect.any(String) },
            ])
            expect(await fopClosureApplicationDataRepository.getSafe(draft.dataId!)).toEqual<ApplicationData>(getApplicationData(session))
            expect(edrProvider.checkSubjectAutoStop).toHaveBeenCalledExactlyOnceWith(session.user.itn)
            expectWorkflowStarted(draft.applicationId)
        })

        it('should check the auto-stop in the registry by the session rnokpp within the request timeout', async () => {
            // Arrange
            const session = getSession()

            vi.mocked(edrProvider.checkSubjectAutoStop).mockRestore()
            const receiveDirectSpy = vi.spyOn(external, 'receiveDirect').mockResolvedValueOnce({ rfId, errors: [] })

            // Act
            await createApplication(session)

            // Assert
            const [draft] = await findApplicationsByUser(session.user.identifier)

            expect(draft).toMatchObject({ status: FopClosureApplicationStatuses.Draft, rfId })
            expect(receiveDirectSpy).toHaveBeenCalledExactlyOnceWith(
                ExternalEvents.CheckSubjectAutoStop,
                { rnokpp: session.user.itn },
                expect.objectContaining({ timeout: config.providers.edr.requestTimeoutMs }),
            )
        })

        it.each<{ status: FopClosureApplicationStatus }>([
            { status: FopClosureApplicationStatuses.Rejected },
            { status: FopClosureApplicationStatuses.Expired },
            { status: FopClosureApplicationStatuses.Cancelled },
            { status: FopClosureApplicationStatuses.Closed },
        ])('should create a new draft when the latest application is $status', async ({ status }) => {
            // Arrange
            const session = getSession()

            const previous = await seed(session, { status })

            // Act
            const result = await createApplication(session)

            // Assert
            const draft = (await findApplicationsByUser(session.user.identifier)).find(
                ({ applicationId }) => applicationId !== previous.applicationId,
            )

            expect(result).toEqual<ActionResult>({ nextStep: NextSteps.ApplicationClosureContacts, applicationId: draft?.applicationId })
            expect(draft?.status).toBe(FopClosureApplicationStatuses.Draft)
            expectWorkflowStarted(draft!.applicationId)
        })
    })

    describe('concurrent creation', () => {
        it.each([FopClosureApplicationStatuses.Draft, FopClosureApplicationStatuses.Sending])(
            `should return ${ProcessCodes.ApplicationAlreadySubmitted} processCode and remove its own data when a concurrent request left a %s application`,
            async (status) => {
                // Arrange
                const session = getSession()

                const concurrentApplication = await seedDraft(session, { status })

                vi.spyOn(fopClosureApplicationRepository, 'findLatestByUserIdentifier').mockResolvedValueOnce(null)
                const getCreatedDataId = spyOnCreatedData()

                // Act
                const result = await createApplication(session)

                // Assert
                expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.ApplicationAlreadySubmitted })
                expect(await findApplicationsByUser(session.user.identifier)).toEqual([
                    expect.objectContaining({ applicationId: concurrentApplication.applicationId, status, rfId: previousRfId }),
                ])
                expect(await fopClosureApplicationDataRepository.getSafe(await getCreatedDataId())).toBeUndefined()
                expect(await fopClosureApplicationDataRepository.getSafe(concurrentApplication.dataId!)).toEqual<ApplicationData>(
                    getApplicationData(session),
                )
                expect(temporalClient.workflow.start).not.toHaveBeenCalled()
            },
        )

        it('should rethrow a database error other than a duplicate key and remove the created data', async () => {
            // Arrange
            const session = getSession()

            vi.spyOn(fopClosureApplicationRepository, 'createDraft').mockRejectedValueOnce(new Error(databaseErrorMessage))
            const getCreatedDataId = spyOnCreatedData()

            // Act & Assert
            await expect(createApplication(session)).rejects.toMatchObject({ message: expect.stringContaining(databaseErrorMessage) })
            expect(await findApplicationsByUser(session.user.identifier)).toHaveLength(0)
            expect(await fopClosureApplicationDataRepository.getSafe(await getCreatedDataId())).toBeUndefined()
            expect(temporalClient.workflow.start).not.toHaveBeenCalled()
        })
    })

    describe('workflow start failure', () => {
        it('should remove the created draft and its data and rethrow the error', async () => {
            // Arrange
            const session = getSession()

            temporalClient.workflow.start.mockRejectedValueOnce(new Error(temporalErrorMessage))
            const getCreatedDataId = spyOnCreatedData()

            // Act & Assert
            await expect(createApplication(session)).rejects.toMatchObject({ message: expect.stringContaining(temporalErrorMessage) })
            expect(await findApplicationsByUser(session.user.identifier)).toHaveLength(0)
            expect(await fopClosureApplicationDataRepository.getSafe(await getCreatedDataId())).toBeUndefined()
        })

        it('should keep the created draft and its data and rethrow the start error when the rollback fails', async () => {
            // Arrange
            const session = getSession()

            temporalClient.workflow.start.mockRejectedValueOnce(new Error(temporalErrorMessage))
            vi.spyOn(fopClosureApplicationRepository, 'deleteDraft').mockRejectedValueOnce(new Error(databaseErrorMessage))
            const getCreatedDataId = spyOnCreatedData()

            // Act & Assert
            await expect(createApplication(session)).rejects.toMatchObject({ message: expect.stringContaining(temporalErrorMessage) })

            const createdDataId = await getCreatedDataId()

            expect(await findApplicationsByUser(session.user.identifier)).toEqual([
                expect.objectContaining({ status: FopClosureApplicationStatuses.Draft, dataId: createdDataId }),
            ])
            expect(await fopClosureApplicationDataRepository.getSafe(createdDataId)).toEqual<ApplicationData>(getApplicationData(session))
        })
    })

    describe('registry refusal', () => {
        it(`should return ${ProcessCodes.EdrRegistryUnavailable} processCode when the registry is unavailable`, async () => {
            // Arrange
            const session = getSession()

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockRejectedValueOnce(new Error('EDR is unavailable'))

            // Act
            const result = await createApplication(session)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.EdrRegistryUnavailable })
            expect(await findApplicationsByUser(session.user.identifier)).toHaveLength(0)
            expect(temporalClient.workflow.start).not.toHaveBeenCalled()
        })

        it.each<CheckSubjectAutoStopResponse>([{ rfId: null, errors: null }, { errors: [] }])(
            `should return ${ProcessCodes.EdrSubjectNotFound} processCode when the registry returns neither rfId nor errors: %o`,
            async (response) => {
                const session = getSession()

                vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValueOnce(response)

                const result = await createApplication(session)

                expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.EdrSubjectNotFound })
                expect(await findApplicationsByUser(session.user.identifier)).toHaveLength(0)
            },
        )

        it.each([
            { code: EdrCheckSubjectAutoStopErrorCodes.SubjectNotFound, processCode: ProcessCodes.EdrSubjectNotFoundByParameters },
            { code: EdrCheckSubjectAutoStopErrorCodes.SeveralSubjectsFound, processCode: ProcessCodes.EdrSeveralSubjectsFound },
            { code: EdrCheckSubjectAutoStopErrorCodes.SubjectNotRegistered, processCode: ProcessCodes.EdrSubjectNotRegistered },
            {
                code: EdrCheckSubjectAutoStopErrorCodes.UnfinishedRegistrationActions,
                processCode: ProcessCodes.EdrUnfinishedRegistrationActions,
            },
            { code: EdrCheckSubjectAutoStopErrorCodes.UnfinishedCaseTransfer, processCode: ProcessCodes.EdrUnfinishedCaseTransfer },
            { code: EdrCheckSubjectAutoStopErrorCodes.RegistrationActionsBanned, processCode: ProcessCodes.EdrRegistrationActionsBanned },
            { code: EdrCheckSubjectAutoStopErrorCodes.OperationForbidden, processCode: ProcessCodes.EdrOperationForbidden },
        ])('should return $processCode processCode when the registry refuses with $code', async ({ code, processCode }) => {
            // Arrange
            const session = getSession()

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValueOnce({ errors: [getEdrError(code)] })

            // Act
            const result = await createApplication(session)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode })
            expect(await findApplicationsByUser(session.user.identifier)).toHaveLength(0)
            expect(temporalClient.workflow.start).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.EdrRegistryUnavailable} processCode when the registry refuses with an unknown code`, async () => {
            // Arrange
            const session = getSession()

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValueOnce({ errors: [getEdrError(19999)] })

            // Act
            const result = await createApplication(session)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.EdrRegistryUnavailable })
        })

        it('should return the processCode of the first known refusal when the registry returns several', async () => {
            // Arrange
            const session = getSession()
            const errors = [
                getEdrError(19999),
                getEdrError(EdrCheckSubjectAutoStopErrorCodes.UnfinishedRegistrationActions),
                getEdrError(EdrCheckSubjectAutoStopErrorCodes.RegistrationActionsBanned),
            ]

            vi.spyOn(edrProvider, 'checkSubjectAutoStop').mockResolvedValueOnce({ errors })

            // Act
            const result = await createApplication(session)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.EdrUnfinishedRegistrationActions })
        })
    })

    describe('access', () => {
        it.each([
            FopClosureApplicationStatuses.Draft,
            FopClosureApplicationStatuses.SignatureAwaiting,
            FopClosureApplicationStatuses.Sending,
            FopClosureApplicationStatuses.Accepted,
        ])(`should return ${ProcessCodes.ApplicationAlreadySubmitted} processCode while the latest application is %s`, async (status) => {
            // Arrange
            const session = getSession()

            const application = await seedDraft(session, { status })

            // Act
            const result = await createApplication(session)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.ApplicationAlreadySubmitted })
            expect(await findApplicationsByUser(session.user.identifier)).toEqual([
                expect.objectContaining({ applicationId: application.applicationId, status, rfId: previousRfId }),
            ])
            expect(edrProvider.checkSubjectAutoStop).not.toHaveBeenCalled()
            expect(temporalClient.workflow.start).not.toHaveBeenCalled()
        })
    })
})

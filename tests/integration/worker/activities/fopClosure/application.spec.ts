import { randomUUID } from 'node:crypto'

import { DateTime } from 'luxon'
import { DeepMockProxy } from 'vitest-mock-extended'

import { EncryptedStorageService, Types } from '@diia-inhouse/db'
import { EventBus, ExternalCommunicator } from '@diia-inhouse/diia-queue'
import { FileClient } from '@diia-inhouse/file-service-client'
import { DurationMs, HttpStatusCode, Logger, TemplateStub } from '@diia-inhouse/types'
import { TemporalClient } from '@diia-inhouse/workflow/client'
import { MockActivityEnvironment } from '@diia-inhouse/workflow/testing'

import { MessageTemplateCode, MessageTemplateCodes } from '#services/fopClosure/notification.types.js'

import EdrProvider from '#providers/edr/index.js'
import {
    EdrRegisterSubjectAutoStopDocumentNumbers,
    EdrRegisterSubjectAutoStopDocumentTypes,
    EdrRegisterSubjectAutoStopErrorCodes,
    EdrRegistrationMessage,
    EdrRegistrationMessageLevels,
} from '#providers/edr/types.js'

import {
    FopClosureApplication,
    FopClosureApplicationClosableStatuses,
    FopClosureApplicationReasonCodes,
    FopClosureApplicationStatuses,
} from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { dbUtils, findApplication } from '#tests/utils/dbUtils.js'
import { getApp } from '#tests/utils/getApp.js'

import { AppConfig } from '#configs/config.types.js'
import { ExternalEvents, InternalEvents } from '#configs/queue.types.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'
import { FopClosureApplicationActivities } from '#worker/activities/fopClosure/application.js'
import { ActivityFailureTypes } from '#worker/activities/fopClosure/application.types.js'
import {
    FopClosureApplicationWorkflow,
    applicationCancelledSignal,
    applicationSignedSignal,
} from '#worker/workflows/fopClosure/fopClosureApplication.js'

const applicationFileId = 'application-pdf-file-id'
const extractFileId = 'extract-pdf-file-id'
const rfId = 1234567
const opId = 101
const internalRfNum = '2000001234567'
const code = 555
const extractContent = Buffer.from('extract').toString('base64')
const extractNotReadyMessage = 'EDR extract is not ready'
const rejectionReason = 'rejection reason from the registry'
const unknownErrorCode = 99999
const errorCodes = EdrRegisterSubjectAutoStopErrorCodes
const applicationHash = 'application-hash'
const operationHash = 'operation-hash'
const applicationSignature = 'application-signature'
const operationSignature = 'operation-signature'

function getRegistryError(
    errorCode: number,
    reason = rejectionReason,
    level: string = EdrRegistrationMessageLevels.Error,
): EdrRegistrationMessage {
    return { id: 'Client', code: errorCode, reason, level, causeBy: 'subjFullName' }
}

function getApplicationData(overrides: Partial<ApplicationData> = {}): ApplicationData {
    return {
        lastName: 'Lastname',
        firstName: 'Firstname',
        rnokpp: '1234567890',
        phoneNumber: '+380950050505',
        email: 'applicant@example.com',
        ...overrides,
    }
}

interface SeededSendingApplication {
    application: FopClosureApplication
    data: ApplicationData
    dataId: Types.ObjectId
    submittedAt: Date
}

const homeAction = { type: 'fopClosure', subtype: 'homeFopClosure' }

const getPushPayload = (templateCode: MessageTemplateCode, application: FopClosureApplication, templateParams?: object): object =>
    expect.objectContaining({
        templateCode,
        userIdentifier: application.userIdentifier,
        resourceId: application.applicationId,
        templateParams,
        action: homeAction,
    })

const getCancelledPushPayload = (application: FopClosureApplication): object =>
    expect.objectContaining({
        templateCode: MessageTemplateCodes.ApplicationCancelled,
        userIdentifier: application.userIdentifier,
        resourceId: undefined,
        action: homeAction,
    })

describe(`Activities ${FopClosureApplicationActivities.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let testEnv: MockActivityEnvironment
    let activities: FopClosureApplicationActivities
    let dataRepository: FopClosureApplicationDataRepository
    let encryptedStorage: EncryptedStorageService
    let edrProvider: EdrProvider
    let external: ExternalCommunicator
    let fileClient: FileClient
    let eventBus: EventBus
    let temporalClient: DeepMockProxy<TemporalClient>
    let config: AppConfig
    let cleanupIds: string[] = []
    let cleanupDataIds: Types.ObjectId[] = []

    beforeAll(async () => {
        app = await getApp()
        testEnv = new MockActivityEnvironment()
        dataRepository = app.container.resolve<FopClosureApplicationDataRepository>('fopClosureApplicationDataRepository')
        encryptedStorage = app.container.resolve<EncryptedStorageService>('encryptedStorage')
        edrProvider = app.container.resolve<EdrProvider>('edrProvider')
        external = app.container.resolve<ExternalCommunicator>('external')
        fileClient = app.container.resolve<FileClient>('fileClient')
        eventBus = app.container.resolve<EventBus>('eventBus')
        temporalClient = app.container.resolve('temporalClient') as DeepMockProxy<TemporalClient>
        config = app.container.resolve<AppConfig>('config')
        activities = app.container.build(FopClosureApplicationActivities)
    })

    beforeEach(() => {
        cleanupIds = []
        cleanupDataIds = []
        vi.spyOn(eventBus, 'publish').mockResolvedValue()
        vi.spyOn(fileClient, 'deleteStorageFile').mockResolvedValue({})
    })

    afterEach(async () => {
        await dbUtils(app).fopClosureApplication.cleanupBy('applicationId', cleanupIds)
        await Promise.all(cleanupDataIds.map(async (dataId) => await dataRepository.remove(dataId)))
    })

    const seed = async (overrides: Partial<FopClosureApplication> = {}): Promise<FopClosureApplication> => {
        const seeded = await dbUtils(app).fopClosureApplication.seed.save({ userIdentifier: randomUUID(), ...overrides })

        cleanupIds.push(seeded.applicationId)

        return seeded
    }

    const getSignedFiles = (applicationId: string): Required<Pick<ApplicationData, 'hashedFiles' | 'signedItems'>> => {
        const { applicationFileName } = config.fopClosure.application
        const pdfName = `${applicationFileName}-${applicationId}.pdf`
        const jsonName = `${applicationFileName}-${applicationId}.json`

        return {
            hashedFiles: [
                { fileName: pdfName, fileHash: applicationHash },
                { fileName: jsonName, fileHash: operationHash },
            ],
            signedItems: [
                { name: pdfName, signature: applicationSignature },
                { name: jsonName, signature: operationSignature },
            ],
        }
    }

    const getSignedApplicationData = (applicationId: string): ApplicationData =>
        getApplicationData({ middleName: 'Middlename', ...getSignedFiles(applicationId) })

    const seedSending = async (
        getData: (applicationId: string) => ApplicationData = (applicationId): ApplicationData =>
            getApplicationData(getSignedFiles(applicationId)),
    ): Promise<SeededSendingApplication> => {
        const applicationId = randomUUID()
        const data = getData(applicationId)
        const dataId = await dataRepository.create(data)
        const submittedAt = DateTime.utc().minus({ minutes: 5 }).startOf('second').toJSDate()

        cleanupDataIds.push(dataId)
        const application = await seed({
            applicationId,
            status: FopClosureApplicationStatuses.Sending,
            dataId,
            applicationFileId,
            rfId,
            submittedAt,
        })

        return { application, data, dataId, submittedAt }
    }

    const expectDataProlonged = async (dataId: Types.ObjectId, data: ApplicationData): Promise<void> => {
        const expectedExpiresAt = Date.now() + config.fopClosure.application.resultDataTtlMs

        expect(await dataRepository.getSafe(dataId)).toEqual<ApplicationData>(data)
        expect(Math.abs((await encryptedStorage.getExpiration(dataId.toString())).getTime() - expectedExpiresAt)).toBeLessThan(
            DurationMs.Minute,
        )
    }

    const expectPushed = (templateCode: MessageTemplateCode, application: FopClosureApplication, templateParams?: object): void => {
        expect(eventBus.publish).toHaveBeenCalledExactlyOnceWith(
            InternalEvents.NotifyWithPushes,
            getPushPayload(templateCode, application, templateParams),
            expect.anything(),
        )
    }

    const seedAccepted = async (data: ApplicationData = getApplicationData({ code })): Promise<SeededSendingApplication> => {
        const applicationId = randomUUID()
        const dataId = await dataRepository.create(data)
        const submittedAt = DateTime.utc().minus({ minutes: 5 }).startOf('second').toJSDate()

        cleanupDataIds.push(dataId)
        const application = await seed({
            applicationId,
            status: FopClosureApplicationStatuses.Accepted,
            dataId,
            applicationFileId,
            rfId,
            opId,
            submittedAt,
        })

        return { application, data, dataId, submittedAt }
    }

    const getOutdatedDate = (): Date =>
        DateTime.utc()
            .minus({ milliseconds: config.fopClosure.application.statusTimeClosedMs + DurationMs.Hour })
            .toJSDate()

    const getStaleDate = (): Date =>
        DateTime.utc()
            .minus({ milliseconds: config.fopClosure.application.retryIntervalMs + DurationMs.Minute })
            .toJSDate()

    const getUnconfirmedDate = (): Date =>
        DateTime.utc()
            .minus({ milliseconds: config.fopClosure.application.unconfirmedSendingAgeMs + DurationMs.Minute })
            .toJSDate()

    const getExpiredRetentionDate = (): Date =>
        DateTime.utc().minus({ years: config.fopClosure.application.closedRetentionYears, days: 1 }).toJSDate()

    const expectSignalled = (applicationId: string): void => {
        expect(temporalClient.workflow.signalWithStart).toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({
                workflowId: FopClosureApplicationWorkflow.getId(applicationId),
                workflowIdReusePolicy: 'REJECT_DUPLICATE',
                signal: applicationSignedSignal,
            }),
        )
    }

    const expectNotSignalled = (applicationId: string): void => {
        expect(temporalClient.workflow.signalWithStart).not.toHaveBeenCalledWith(
            expect.anything(),
            expect.objectContaining({ workflowId: FopClosureApplicationWorkflow.getId(applicationId) }),
        )
    }

    const getSignalledWorkflowIds = (applications: FopClosureApplication[]): string[] => {
        const workflowIds = new Set(applications.map(({ applicationId }) => FopClosureApplicationWorkflow.getId(applicationId)))

        return temporalClient.workflow.signalWithStart.mock.calls
            .map(([, options]) => options.workflowId)
            .filter((workflowId) => workflowIds.has(workflowId))
    }

    describe('cancelExpiredDraft', () => {
        it.each([FopClosureApplicationStatuses.Draft, FopClosureApplicationStatuses.SignatureAwaiting])(
            'should cancel the %s application by the system, remove its file and data and push about it',
            async (status) => {
                // Arrange
                const dataId = await dataRepository.create(getApplicationData())
                const draft = await seed({ status, dataId, applicationFileId })

                // Act
                const result = await testEnv.run(activities.cancelExpiredDraft.bind(activities), { applicationId: draft.applicationId })

                // Assert
                expect(result).toBe(true)
                expect(await findApplication(draft.applicationId)).toMatchObject({
                    status: FopClosureApplicationStatuses.Cancelled,
                    reasonCode: FopClosureApplicationReasonCodes.CancelledBySystem,
                })
                expect(fileClient.deleteStorageFile).toHaveBeenCalledExactlyOnceWith({ id: applicationFileId })
                expect(await dataRepository.getSafe(dataId)).toBeUndefined()
                expect(eventBus.publish).toHaveBeenCalledExactlyOnceWith(
                    InternalEvents.NotifyWithPushes,
                    getCancelledPushPayload(draft),
                    expect.anything(),
                )
                expect(temporalClient.workflow.getHandle).not.toHaveBeenCalled()
            },
        )

        it('should report false and push nothing when the draft is already signed', async () => {
            // Arrange
            const { application } = await seedSending()

            // Act
            const result = await testEnv.run(activities.cancelExpiredDraft.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(result).toBe(false)
            expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
            expect(eventBus.publish).not.toHaveBeenCalled()
        })

        it('should report true and push nothing when the applicant has already cancelled the draft', async () => {
            // Arrange
            const draft = await seed({
                status: FopClosureApplicationStatuses.Cancelled,
                reasonCode: FopClosureApplicationReasonCodes.CancelledDraft,
            })

            // Act
            const result = await testEnv.run(activities.cancelExpiredDraft.bind(activities), { applicationId: draft.applicationId })

            // Assert
            expect(result).toBe(true)
            expect(await findApplication(draft.applicationId)).toMatchObject({
                status: FopClosureApplicationStatuses.Cancelled,
                reasonCode: FopClosureApplicationReasonCodes.CancelledDraft,
            })
            expect(fileClient.deleteStorageFile).not.toHaveBeenCalled()
            expect(eventBus.publish).not.toHaveBeenCalled()
        })
    })

    describe('getSubmittedAt', () => {
        it('should return the moment the application moved to sending', async () => {
            // Arrange
            const { application, submittedAt } = await seedSending()

            // Act
            const result = await testEnv.run(activities.getSubmittedAt.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(result).toBe(submittedAt.getTime())
        })

        it('should return null when the application is not sending', async () => {
            // Arrange
            const { application } = await seedAccepted()

            // Act
            const result = await testEnv.run(activities.getSubmittedAt.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(result).toBeNull()
        })
    })

    describe('submitApplication', () => {
        it('should submit the signed application to the registry, keep the access code in its data and return the registration action id', async () => {
            // Arrange
            const { application, data, dataId, submittedAt } = await seedSending()
            const registerSpy = vi
                .spyOn(edrProvider, 'registerSubjectAutoStop')
                .mockResolvedValueOnce({ OpId: opId, Code: code, InternalRfNum: internalRfNum, errors: null })

            // Act
            const result = await testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(result).toEqual({ isAccepted: true, opId })
            expect(await dataRepository.getSafe(dataId)).toEqual<ApplicationData>({ ...data, code })
            expect(registerSpy).toHaveBeenCalledExactlyOnceWith({
                rfId,
                sign: operationSignature,
                documents: [
                    {
                        dtName: null,
                        docNumber: EdrRegisterSubjectAutoStopDocumentNumbers.WithoutNumber,
                        docDate: submittedAt.toISOString(),
                        docPublisher: null,
                        docDateFinal: null,
                        reqReqId: null,
                        docTypeExtension: null,
                        docType: EdrRegisterSubjectAutoStopDocumentTypes.Application,
                        clientId: expect.any(String),
                        hash: applicationHash,
                    },
                ],
                files: [{ clientId: expect.any(String), file: applicationSignature }],
            })

            const [request] = registerSpy.mock.calls[0]

            expect(request.files[0]?.clientId).toBe(request.documents[0]?.clientId)
        })

        it('should wait for the registry response within the submission timeout', async () => {
            // Arrange
            const { application } = await seedSending()
            const receiveDirectSpy = vi
                .spyOn(external, 'receiveDirect')
                .mockResolvedValueOnce({ OpId: opId, Code: code, InternalRfNum: internalRfNum, errors: null })

            // Act
            await testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(receiveDirectSpy).toHaveBeenCalledExactlyOnceWith(
                ExternalEvents.RegisterSubjectAutoStop,
                expect.objectContaining({ rfId }),
                expect.objectContaining({ timeout: config.providers.edr.submissionTimeoutMs }),
            )
        })

        it('should return the refusal with the reason of the first registry error of the highest level', async () => {
            // Arrange
            const { application } = await seedSending()

            vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce({
                errors: [
                    getRegistryError(errorCodes.UnfinishedCaseTransfer, 'warning reason', EdrRegistrationMessageLevels.Warning),
                    getRegistryError(errorCodes.RegistrationActionsBanned),
                    getRegistryError(errorCodes.OperationForbidden, 'second error reason'),
                ],
            })

            // Act
            const result = await testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(result).toEqual({ isAccepted: false, isRejected: true, rejectionReason })
            expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
        })

        it.each([10003, 10004, 10005, 10006])(
            'should return the refusal on the first attempt when the registry returns the error %s',
            async (errorCode) => {
                // Arrange
                const { application } = await seedSending()

                vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce({ errors: [getRegistryError(errorCode)] })

                // Act
                const result = await testEnv.run(activities.submitApplication.bind(activities), {
                    applicationId: application.applicationId,
                })

                // Assert
                expect(result).toEqual({ isAccepted: false, isRejected: true, rejectionReason })
            },
        )

        it.each([9002, 9003, 10000, 10001, 10002, 10007, 10008, 10009, 10010, 10011, 10012, 10013, 10014, 10015, 10017])(
            `should throw a non retryable ${ActivityFailureTypes.SubmissionFailed} error on the first attempt when the registry returns the error %s`,
            async (errorCode) => {
                // Arrange
                const { application } = await seedSending()

                vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce({ errors: [getRegistryError(errorCode)] })

                // Act & Assert
                await expect(
                    testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
                ).rejects.toMatchObject({ nonRetryable: true, type: ActivityFailureTypes.SubmissionFailed })
                expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
            },
        )

        it(`should throw a non retryable ${ActivityFailureTypes.SubmissionUnconfirmed} error on the first attempt when the registry returns an unknown error`, async () => {
            // Arrange
            const { application } = await seedSending()

            vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce({ errors: [getRegistryError(unknownErrorCode)] })

            // Act & Assert
            await expect(
                testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
            ).rejects.toMatchObject({ nonRetryable: true, type: ActivityFailureTypes.SubmissionUnconfirmed })
            expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
        })

        it.each([10004, 10005])('should return the refusal on a retry when the registry returns the error %s', async (errorCode) => {
            // Arrange
            const { application } = await seedSending()
            const retryTestEnv = new MockActivityEnvironment({ attempt: 2 })

            vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce({ errors: [getRegistryError(errorCode)] })

            // Act
            const result = await retryTestEnv.run(activities.submitApplication.bind(activities), {
                applicationId: application.applicationId,
            })

            // Assert
            expect(result).toEqual({ isAccepted: false, isRejected: true, rejectionReason })
        })

        it.each([10002, 10003, 10006, unknownErrorCode])(
            `should throw a non retryable ${ActivityFailureTypes.SubmissionUnconfirmed} error on a retry when the registry returns the error %s`,
            async (errorCode) => {
                // Arrange
                const { application } = await seedSending()
                const retryTestEnv = new MockActivityEnvironment({ attempt: 2 })

                vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce({ errors: [getRegistryError(errorCode)] })

                // Act & Assert
                await expect(
                    retryTestEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
                ).rejects.toMatchObject({ nonRetryable: true, type: ActivityFailureTypes.SubmissionUnconfirmed })
            },
        )

        it.each([9002, 9003, 10000, 10001, 10007, 10008, 10009, 10010, 10011, 10012, 10013, 10014, 10015, 10017])(
            `should throw a non retryable ${ActivityFailureTypes.SubmissionFailed} error on a retry when the registry returns the error %s`,
            async (errorCode) => {
                // Arrange
                const { application } = await seedSending()
                const retryTestEnv = new MockActivityEnvironment({ attempt: 2 })

                vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce({ errors: [getRegistryError(errorCode)] })

                // Act & Assert
                await expect(
                    retryTestEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
                ).rejects.toMatchObject({ nonRetryable: true, type: ActivityFailureTypes.SubmissionFailed })
            },
        )

        it.each([
            { name: 'without the code', response: { errorMessage: 'validation error' } },
            { name: 'with the code 520', response: { code: 520, errorMessage: 'validation error' } },
        ])(
            `should throw a non retryable ${ActivityFailureTypes.SubmissionFailed} error when the registry does not take the request $name`,
            async ({ response }) => {
                // Arrange
                const { application } = await seedSending()

                vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce(response)

                // Act & Assert
                await expect(
                    testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
                ).rejects.toMatchObject({ nonRetryable: true, type: ActivityFailureTypes.SubmissionFailed })
                expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
            },
        )

        it.each([
            HttpStatusCode.FORBIDDEN,
            HttpStatusCode.INTERNAL_SERVER_ERROR,
            HttpStatusCode.BAD_GATEWAY,
            HttpStatusCode.SERVICE_UNAVAILABLE,
            HttpStatusCode.GATEWAY_TIMEOUT,
        ])('should throw a retryable error when the registry answers with the code %s', async (responseCode) => {
            // Arrange
            const { application } = await seedSending()

            vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce({
                code: responseCode,
                errorMessage: 'registry is unavailable',
            })

            // Act & Assert
            await expect(
                testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
            ).rejects.toMatchObject({ message: `EDR is unavailable: ${responseCode}` })
            expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
        })

        it('should return the registration action id without the access code when the registry has not returned it', async () => {
            // Arrange
            const { application, data, dataId } = await seedSending()

            vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce({ OpId: opId, Code: null, InternalRfNum: internalRfNum })

            // Act
            const result = await testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(result).toEqual({ isAccepted: true, opId })
            expect(await dataRepository.getSafe(dataId)).toEqual<ApplicationData>(data)
        })

        it('should return the registration action id without a retry when the access code is not saved', async () => {
            // Arrange
            const { application } = await seedSending()

            vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce({ OpId: opId, Code: code, InternalRfNum: internalRfNum })
            vi.spyOn(encryptedStorage, 'update').mockRejectedValueOnce(new Error('MongoDB is temporarily unavailable'))

            // Act
            const result = await testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(result).toEqual({ isAccepted: true, opId })
        })

        it('should throw a retryable error when the registry returns no OpId', async () => {
            // Arrange
            const { application } = await seedSending()

            vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockResolvedValueOnce({ errors: null })

            // Act & Assert
            await expect(
                testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
            ).rejects.toMatchObject({ message: 'EDR registration failed: no OpId in the response' })
        })

        it('should throw a retryable error when the registry is unavailable', async () => {
            // Arrange
            const { application } = await seedSending()

            vi.spyOn(edrProvider, 'registerSubjectAutoStop').mockRejectedValueOnce(new Error('Timeout'))

            // Act & Assert
            await expect(
                testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
            ).rejects.toMatchObject({ message: 'Timeout' })
        })

        it('should throw a retryable error without a submission when the data storage fails', async () => {
            // Arrange
            const { application } = await seedSending()
            const registerSpy = vi.spyOn(edrProvider, 'registerSubjectAutoStop')

            vi.spyOn(encryptedStorage, 'get').mockRejectedValueOnce(new Error('MongoDB is temporarily unavailable'))

            // Act & Assert
            await expect(
                testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
            ).rejects.toMatchObject({ message: 'MongoDB is temporarily unavailable' })
            expect(registerSpy).not.toHaveBeenCalled()
            expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
        })

        it('should throw a non retryable error when the application data is gone', async () => {
            // Arrange
            const { application, dataId } = await seedSending()
            const registerSpy = vi.spyOn(edrProvider, 'registerSubjectAutoStop')

            await dataRepository.remove(dataId)

            // Act & Assert
            await expect(
                testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
            ).rejects.toMatchObject({ nonRetryable: true, type: ActivityFailureTypes.MissingApplicationData })
            expect(registerSpy).not.toHaveBeenCalled()
        })

        it('should throw a non retryable error when the application is not sending', async () => {
            // Arrange
            const application = await seed({ status: FopClosureApplicationStatuses.Accepted })
            const registerSpy = vi.spyOn(edrProvider, 'registerSubjectAutoStop')

            // Act & Assert
            await expect(
                testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
            ).rejects.toMatchObject({ nonRetryable: true, type: ActivityFailureTypes.ApplicationNotSending })
            expect(registerSpy).not.toHaveBeenCalled()
        })

        it.each([
            { name: 'the application signature', extension: '.pdf' },
            { name: 'the operation data signature', extension: '.json' },
        ])('should throw a non retryable error when $name is missing', async ({ extension }) => {
            // Arrange
            const { application } = await seedSending((applicationId) => {
                const { hashedFiles, signedItems } = getSignedFiles(applicationId)

                return getApplicationData({ hashedFiles, signedItems: signedItems.filter(({ name }) => !name.endsWith(extension)) })
            })
            const registerSpy = vi.spyOn(edrProvider, 'registerSubjectAutoStop')

            // Act & Assert
            await expect(
                testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
            ).rejects.toMatchObject({ nonRetryable: true, type: ActivityFailureTypes.MissingApplicationData })
            expect(registerSpy).not.toHaveBeenCalled()
        })

        it('should throw a non retryable error when the application hash is missing', async () => {
            // Arrange
            const { application } = await seedSending((applicationId) => {
                const { signedItems } = getSignedFiles(applicationId)

                return getApplicationData({ hashedFiles: [], signedItems })
            })
            const registerSpy = vi.spyOn(edrProvider, 'registerSubjectAutoStop')

            // Act & Assert
            await expect(
                testEnv.run(activities.submitApplication.bind(activities), { applicationId: application.applicationId }),
            ).rejects.toMatchObject({ nonRetryable: true, type: ActivityFailureTypes.MissingApplicationData })
            expect(registerSpy).not.toHaveBeenCalled()
        })
    })

    describe('acceptApplication', () => {
        it('should accept the application with the registration action id, prolong its data and push about it', async () => {
            // Arrange
            const { application, data, dataId } = await seedSending(getSignedApplicationData)

            // Act
            await testEnv.run(activities.acceptApplication.bind(activities), { applicationId: application.applicationId, opId })

            // Assert
            const stored = await findApplication(application.applicationId)

            expect(stored).toMatchObject({ status: FopClosureApplicationStatuses.Accepted, opId, applicationFileId, dataId })
            await expectDataProlonged(dataId, data)
            expectPushed(MessageTemplateCodes.ApplicationAccepted, application)
        })

        it('should accept the application and push about it even when its data is gone', async () => {
            // Arrange
            const { application, dataId } = await seedSending()

            await dataRepository.remove(dataId)

            // Act
            await testEnv.run(activities.acceptApplication.bind(activities), { applicationId: application.applicationId, opId })

            // Assert
            expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Accepted)
            expectPushed(MessageTemplateCodes.ApplicationAccepted, application)
        })

        it('should push nothing when the application is no longer sending', async () => {
            // Arrange
            const application = await seed({ status: FopClosureApplicationStatuses.Expired })

            // Act
            await testEnv.run(activities.acceptApplication.bind(activities), { applicationId: application.applicationId, opId })

            // Assert
            expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Expired)
            expect(eventBus.publish).not.toHaveBeenCalled()
        })
    })

    describe('rejectApplication', () => {
        it('should reject the application with the reason, prolong its data and push the reason', async () => {
            // Arrange
            const { application, data, dataId } = await seedSending(getSignedApplicationData)

            // Act
            await testEnv.run(activities.rejectApplication.bind(activities), { applicationId: application.applicationId, rejectionReason })

            // Assert
            expect(await findApplication(application.applicationId)).toMatchObject({
                status: FopClosureApplicationStatuses.Rejected,
                rejectionReason,
                dataId,
            })
            await expectDataProlonged(dataId, data)
            expectPushed(MessageTemplateCodes.ApplicationRejected, application, { [TemplateStub.Reason]: rejectionReason })
        })

        it('should reject the application and push without the reason when the registry has not returned it', async () => {
            // Arrange
            const { application } = await seedSending()

            // Act
            await testEnv.run(activities.rejectApplication.bind(activities), { applicationId: application.applicationId })

            // Assert
            const stored = await findApplication(application.applicationId)

            expect(stored?.status).toBe(FopClosureApplicationStatuses.Rejected)
            expect(stored?.rejectionReason).toBeUndefined()
            expectPushed(MessageTemplateCodes.ApplicationRejected, application)
        })

        it('should push nothing when the application is no longer sending', async () => {
            // Arrange
            const application = await seed({ status: FopClosureApplicationStatuses.Expired })

            // Act
            await testEnv.run(activities.rejectApplication.bind(activities), { applicationId: application.applicationId, rejectionReason })

            // Assert
            expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Expired)
            expect(eventBus.publish).not.toHaveBeenCalled()
        })
    })

    describe('expireApplication', () => {
        it.each([
            { reasonCode: FopClosureApplicationReasonCodes.SendingFailed, templateCode: MessageTemplateCodes.ApplicationNotSent },
            { reasonCode: FopClosureApplicationReasonCodes.SendingUnconfirmed, templateCode: MessageTemplateCodes.ApplicationUnconfirmed },
        ])(
            'should expire the application with $reasonCode, prolong its data and push $templateCode',
            async ({ reasonCode, templateCode }) => {
                // Arrange
                const { application, data, dataId } = await seedSending(getSignedApplicationData)

                // Act
                await testEnv.run(activities.expireApplication.bind(activities), { applicationId: application.applicationId, reasonCode })

                // Assert
                expect(await findApplication(application.applicationId)).toMatchObject({
                    status: FopClosureApplicationStatuses.Expired,
                    reasonCode,
                    dataId,
                })
                await expectDataProlonged(dataId, data)
                expectPushed(templateCode, application)
            },
        )

        it('should push nothing when the application is no longer sending', async () => {
            // Arrange
            const application = await seed({ status: FopClosureApplicationStatuses.Accepted })

            // Act
            await testEnv.run(activities.expireApplication.bind(activities), {
                applicationId: application.applicationId,
                reasonCode: FopClosureApplicationReasonCodes.SendingUnconfirmed,
            })

            // Assert
            expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Accepted)
            expect(eventBus.publish).not.toHaveBeenCalled()
        })
    })

    describe('fetchExtract', () => {
        it('should fetch the registry extract by the access code from the data and attach it to the accepted application', async () => {
            // Arrange
            const { application } = await seedAccepted()
            const extractSpy = vi.spyOn(edrProvider, 'getSubjectAutoStopExtract').mockResolvedValueOnce(extractContent)
            const uploadSpy = vi.spyOn(fileClient, 'uploadPrivateFile').mockResolvedValueOnce({ id: extractFileId })

            // Act
            await testEnv.run(activities.fetchExtract.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(extractSpy).toHaveBeenCalledExactlyOnceWith(code, config.providers.edr.extractTimeoutMs)
            expect(uploadSpy).toHaveBeenCalledExactlyOnceWith(
                expect.objectContaining({
                    data: Buffer.from(extractContent, 'base64'),
                    fileName: expect.stringContaining(`-${config.fopClosure.application.extractFileName}-${application.applicationId}.pdf`),
                    expiresInSeconds: config.fopClosure.application.fileTtlS,
                }),
            )
            expect((await findApplication(application.applicationId))?.extractFileId).toBe(extractFileId)
            expect(fileClient.deleteStorageFile).not.toHaveBeenCalled()
        })

        it('should wait for the registry extract within the extract timeout', async () => {
            // Arrange
            const { application } = await seedAccepted()
            const receiveDirectSpy = vi.spyOn(external, 'receiveDirect').mockResolvedValueOnce({ file: extractContent })

            vi.spyOn(fileClient, 'uploadPrivateFile').mockResolvedValueOnce({ id: extractFileId })

            // Act
            await testEnv.run(activities.fetchExtract.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(receiveDirectSpy).toHaveBeenCalledExactlyOnceWith(
                ExternalEvents.SubjectAutoStopExtract,
                { code },
                expect.objectContaining({ timeout: config.providers.edr.extractTimeoutMs }),
            )
        })

        it('should throw while the registry has no extract', async () => {
            // Arrange
            const { application } = await seedAccepted()
            const uploadSpy = vi.spyOn(fileClient, 'uploadPrivateFile')

            vi.spyOn(edrProvider, 'getSubjectAutoStopExtract').mockResolvedValueOnce(undefined)

            // Act & Assert
            await expect(
                testEnv.run(activities.fetchExtract.bind(activities), { applicationId: application.applicationId }),
            ).rejects.toMatchObject({ message: extractNotReadyMessage })
            expect(uploadSpy).not.toHaveBeenCalled()
            expect((await findApplication(application.applicationId))?.extractFileId).toBeUndefined()
        })

        it('should throw and log the registry error when the registry returns an error instead of the extract', async () => {
            // Arrange
            const { application } = await seedAccepted()
            const logger = app.container.resolve<Logger>('logger')
            const loggerSpy = vi.spyOn(logger, 'error')
            const errorMessage = 'Operation is not allowed for the current token'

            vi.spyOn(external, 'receiveDirect').mockResolvedValueOnce({ code: HttpStatusCode.FORBIDDEN, errorMessage })

            // Act & Assert
            await expect(
                testEnv.run(activities.fetchExtract.bind(activities), { applicationId: application.applicationId }),
            ).rejects.toMatchObject({ message: extractNotReadyMessage })
            expect(loggerSpy).toHaveBeenCalledWith('EDR did not return the FOP closure extract', {
                event: ExternalEvents.SubjectAutoStopExtract,
                responseCode: HttpStatusCode.FORBIDDEN,
                errorMessage,
            })
        })

        it('should not ask the registry when the data has no access code', async () => {
            // Arrange
            const { application } = await seedAccepted(getApplicationData())
            const extractSpy = vi.spyOn(edrProvider, 'getSubjectAutoStopExtract')

            // Act
            await testEnv.run(activities.fetchExtract.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(extractSpy).not.toHaveBeenCalled()
            expect((await findApplication(application.applicationId))?.extractFileId).toBeUndefined()
        })

        it.each([
            { name: 'is no longer accepted', overrides: { status: FopClosureApplicationStatuses.Closed } },
            { name: 'already has the extract', overrides: { status: FopClosureApplicationStatuses.Accepted, extractFileId } },
        ])('should not ask the registry when the application $name', async ({ overrides }) => {
            // Arrange
            const application = await seed(overrides)
            const extractSpy = vi.spyOn(edrProvider, 'getSubjectAutoStopExtract')

            // Act
            await testEnv.run(activities.fetchExtract.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect(extractSpy).not.toHaveBeenCalled()
        })

        it('should remove its own extract and keep the attached one when another request attached the extract first', async () => {
            // Arrange
            const { application } = await seedAccepted()
            const attachedExtractFileId = `extract-pdf-${randomUUID()}`

            vi.spyOn(edrProvider, 'getSubjectAutoStopExtract').mockImplementationOnce(async () => {
                await dbUtils(app).fopClosureApplication.updateBy('applicationId', [application.applicationId], {
                    extractFileId: attachedExtractFileId,
                })

                return extractContent
            })
            vi.spyOn(fileClient, 'uploadPrivateFile').mockResolvedValueOnce({ id: extractFileId })

            // Act
            await testEnv.run(activities.fetchExtract.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect((await findApplication(application.applicationId))?.extractFileId).toBe(attachedExtractFileId)
            expect(fileClient.deleteStorageFile).toHaveBeenCalledExactlyOnceWith({ id: extractFileId })
        })

        it('should remove its own extract when the application was closed meanwhile', async () => {
            // Arrange
            const { application } = await seedAccepted()

            vi.spyOn(edrProvider, 'getSubjectAutoStopExtract').mockImplementationOnce(async () => {
                await dbUtils(app).fopClosureApplication.updateBy('applicationId', [application.applicationId], {
                    status: FopClosureApplicationStatuses.Closed,
                })

                return extractContent
            })
            vi.spyOn(fileClient, 'uploadPrivateFile').mockResolvedValueOnce({ id: extractFileId })

            // Act
            await testEnv.run(activities.fetchExtract.bind(activities), { applicationId: application.applicationId })

            // Assert
            expect((await findApplication(application.applicationId))?.extractFileId).toBeUndefined()
            expect(fileClient.deleteStorageFile).toHaveBeenCalledExactlyOnceWith({ id: extractFileId })
        })
    })

    describe('closeOutdatedApplications', () => {
        it.each([
            { status: FopClosureApplicationClosableStatuses[0], reasonCode: FopClosureApplicationReasonCodes.ClosedAccepted },
            { status: FopClosureApplicationClosableStatuses[1], reasonCode: FopClosureApplicationReasonCodes.ClosedRejected },
            { status: FopClosureApplicationClosableStatuses[2], reasonCode: FopClosureApplicationReasonCodes.ClosedExpired },
        ])(
            'should close the $status application older than the closing period with $reasonCode and remove its files and data',
            async ({ status, reasonCode }) => {
                // Arrange
                const dataId: Types.ObjectId = await dataRepository.create(getApplicationData())
                const ownApplicationFileId = `application-pdf-${randomUUID()}`
                const ownExtractFileId = `extract-pdf-${randomUUID()}`
                const application = await seed({
                    status,
                    statusDate: getOutdatedDate(),
                    applicationFileId: ownApplicationFileId,
                    extractFileId: ownExtractFileId,
                    dataId,
                })

                // Act
                await testEnv.run(activities.closeOutdatedApplications.bind(activities))

                // Assert
                const stored = await findApplication(application.applicationId)

                expect(stored).toMatchObject({ status: FopClosureApplicationStatuses.Closed, reasonCode })
                expect(stored).not.toHaveProperty('applicationFileId')
                expect(stored).not.toHaveProperty('extractFileId')
                expect(stored).not.toHaveProperty('dataId')
                expect(fileClient.deleteStorageFile).toHaveBeenCalledWith({ id: ownApplicationFileId })
                expect(fileClient.deleteStorageFile).toHaveBeenCalledWith({ id: ownExtractFileId })
                expect(await dataRepository.getSafe(dataId)).toBeUndefined()
            },
        )

        it('should keep the results younger than the closing period and the applications in other statuses', async () => {
            // Arrange
            const freshDate = DateTime.utc().minus({ hours: 1 }).toJSDate()
            const freshFileId = `application-pdf-${randomUUID()}`
            const sendingFileId = `application-pdf-${randomUUID()}`
            const fresh = await seed({
                status: FopClosureApplicationStatuses.Accepted,
                statusDate: freshDate,
                applicationFileId: freshFileId,
            })
            const sending = await seed({
                status: FopClosureApplicationStatuses.Sending,
                statusDate: getOutdatedDate(),
                applicationFileId: sendingFileId,
            })

            // Act
            await testEnv.run(activities.closeOutdatedApplications.bind(activities))

            // Assert
            expect((await findApplication(fresh.applicationId))?.status).toBe(FopClosureApplicationStatuses.Accepted)
            expect((await findApplication(sending.applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
            expect(fileClient.deleteStorageFile).not.toHaveBeenCalledWith({ id: freshFileId })
            expect(fileClient.deleteStorageFile).not.toHaveBeenCalledWith({ id: sendingFileId })
        })

        it('should close all the outdated applications batch by batch', async () => {
            // Arrange
            const { batchDocumentsSize } = config.fopClosure.application
            const outdatedDate = getOutdatedDate()
            const applications = [
                await seed({ status: FopClosureApplicationStatuses.Accepted, statusDate: outdatedDate }),
                await seed({ status: FopClosureApplicationStatuses.Rejected, statusDate: outdatedDate }),
                await seed({ status: FopClosureApplicationStatuses.Expired, statusDate: outdatedDate }),
            ]

            config.fopClosure.application.batchDocumentsSize = 1

            try {
                // Act
                await testEnv.run(activities.closeOutdatedApplications.bind(activities))
            } finally {
                config.fopClosure.application.batchDocumentsSize = batchDocumentsSize
            }

            // Assert
            const statuses = await Promise.all(
                applications.map(async ({ applicationId }) => (await findApplication(applicationId))?.status),
            )

            expect(statuses).toEqual([
                FopClosureApplicationStatuses.Closed,
                FopClosureApplicationStatuses.Closed,
                FopClosureApplicationStatuses.Closed,
            ])
        })
    })

    describe('cancelOutdatedDrafts', () => {
        it('should cancel by the system only the drafts created before the outdated age and signal their workflows', async () => {
            // Arrange
            const signalSpy = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)

            temporalClient.workflow.getHandle.mockReturnValue({ signal: signalSpy } as unknown as ReturnType<
                TemporalClient['workflow']['getHandle']
            >)

            const outdatedDate = DateTime.utc()
                .minus({ milliseconds: config.fopClosure.application.outdatedDraftAgeMs + DurationMs.Hour })
                .toJSDate()
            const freshDate = DateTime.utc().minus({ hours: 1 }).toJSDate()
            const outdated = await seed({ status: FopClosureApplicationStatuses.Draft, createdAt: outdatedDate, statusDate: outdatedDate })
            const fresh = await seed({ status: FopClosureApplicationStatuses.Draft, createdAt: freshDate, statusDate: freshDate })
            const outdatedSignatureAwaiting = await seed({
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                createdAt: outdatedDate,
                statusDate: freshDate,
            })

            // Act
            await testEnv.run(activities.cancelOutdatedDrafts.bind(activities))

            // Assert
            expect(await findApplication(outdated.applicationId)).toMatchObject({
                status: FopClosureApplicationStatuses.Cancelled,
                reasonCode: FopClosureApplicationReasonCodes.CancelledBySystem,
            })
            expect((await findApplication(outdatedSignatureAwaiting.applicationId))?.status).toBe(FopClosureApplicationStatuses.Cancelled)
            expect((await findApplication(fresh.applicationId))?.status).toBe(FopClosureApplicationStatuses.Draft)
            expect(temporalClient.workflow.getHandle).toHaveBeenCalledWith(FopClosureApplicationWorkflow.getId(outdated.applicationId))
            expect(temporalClient.workflow.getHandle).not.toHaveBeenCalledWith(FopClosureApplicationWorkflow.getId(fresh.applicationId))
            expect(signalSpy).toHaveBeenCalledWith(applicationCancelledSignal)
            expect(eventBus.publish).toHaveBeenCalledWith(
                InternalEvents.NotifyWithPushes,
                getCancelledPushPayload(outdated),
                expect.anything(),
            )
            expect(eventBus.publish).not.toHaveBeenCalledWith(
                InternalEvents.NotifyWithPushes,
                getCancelledPushPayload(fresh),
                expect.anything(),
            )
        })

        it('should cancel all the outdated drafts batch by batch', async () => {
            // Arrange
            temporalClient.workflow.getHandle.mockReturnValue({
                signal: vi.fn<() => Promise<void>>().mockResolvedValue(undefined),
            } as unknown as ReturnType<TemporalClient['workflow']['getHandle']>)

            const { batchDocumentsSize } = config.fopClosure.application
            const outdatedDate = DateTime.utc()
                .minus({ milliseconds: config.fopClosure.application.outdatedDraftAgeMs + DurationMs.Hour })
                .toJSDate()
            const drafts = [
                await seed({ status: FopClosureApplicationStatuses.Draft, createdAt: outdatedDate, statusDate: outdatedDate }),
                await seed({ status: FopClosureApplicationStatuses.SignatureAwaiting, createdAt: outdatedDate, statusDate: outdatedDate }),
            ]

            config.fopClosure.application.batchDocumentsSize = 1

            try {
                // Act
                await testEnv.run(activities.cancelOutdatedDrafts.bind(activities))
            } finally {
                config.fopClosure.application.batchDocumentsSize = batchDocumentsSize
            }

            // Assert
            const statuses = await Promise.all(drafts.map(async ({ applicationId }) => (await findApplication(applicationId))?.status))

            expect(statuses).toEqual([FopClosureApplicationStatuses.Cancelled, FopClosureApplicationStatuses.Cancelled])
        })
    })

    describe('resumeSendingApplications', () => {
        it('should signal the workflows of the applications sending longer than the retry interval', async () => {
            // Arrange
            const stale = await seed({ status: FopClosureApplicationStatuses.Sending, statusDate: getStaleDate() })
            const fresh = await seed({
                status: FopClosureApplicationStatuses.Sending,
                statusDate: DateTime.utc().minus({ minutes: 5 }).toJSDate(),
            })
            const accepted = await seed({ status: FopClosureApplicationStatuses.Accepted, statusDate: getStaleDate() })

            // Act
            await testEnv.run(activities.resumeSendingApplications.bind(activities))

            // Assert
            expectSignalled(stale.applicationId)
            expectNotSignalled(fresh.applicationId)
            expectNotSignalled(accepted.applicationId)
            expect((await findApplication(stale.applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
        })

        it('should signal all the stale applications batch by batch', async () => {
            // Arrange
            const { batchDocumentsSize } = config.fopClosure.application
            const applications = [
                await seed({ status: FopClosureApplicationStatuses.Sending, statusDate: getStaleDate() }),
                await seed({ status: FopClosureApplicationStatuses.Sending, statusDate: getStaleDate() }),
            ]

            config.fopClosure.application.batchDocumentsSize = 1

            try {
                // Act
                await testEnv.run(activities.resumeSendingApplications.bind(activities))
            } finally {
                config.fopClosure.application.batchDocumentsSize = batchDocumentsSize
            }

            // Assert
            expect(getSignalledWorkflowIds(applications).toSorted()).toEqual(
                applications.map(({ applicationId }) => FopClosureApplicationWorkflow.getId(applicationId)).toSorted(),
            )
        })

        it('should go on with the other applications when a signal fails', async () => {
            // Arrange
            const { batchDocumentsSize } = config.fopClosure.application
            const applications = [
                await seed({ status: FopClosureApplicationStatuses.Sending, statusDate: getStaleDate() }),
                await seed({ status: FopClosureApplicationStatuses.Sending, statusDate: getStaleDate() }),
            ]

            temporalClient.workflow.signalWithStart.mockRejectedValueOnce(new Error('Temporal is temporarily unavailable'))
            config.fopClosure.application.batchDocumentsSize = 1

            try {
                // Act
                await testEnv.run(activities.resumeSendingApplications.bind(activities))
            } finally {
                config.fopClosure.application.batchDocumentsSize = batchDocumentsSize
            }

            // Assert
            expect(getSignalledWorkflowIds(applications).toSorted()).toEqual(
                applications.map(({ applicationId }) => FopClosureApplicationWorkflow.getId(applicationId)).toSorted(),
            )
        })
    })

    describe('expireUnconfirmedApplications', () => {
        it(`should expire with ${FopClosureApplicationReasonCodes.SendingUnconfirmed} and push about only the applications sending longer than the budget with the margin`, async () => {
            // Arrange
            const unconfirmed = await seed({ status: FopClosureApplicationStatuses.Sending, statusDate: getUnconfirmedDate() })
            const stale = await seed({ status: FopClosureApplicationStatuses.Sending, statusDate: getStaleDate() })
            const accepted = await seed({ status: FopClosureApplicationStatuses.Accepted, statusDate: getUnconfirmedDate() })

            // Act
            await testEnv.run(activities.expireUnconfirmedApplications.bind(activities))

            // Assert
            expect(await findApplication(unconfirmed.applicationId)).toMatchObject({
                status: FopClosureApplicationStatuses.Expired,
                reasonCode: FopClosureApplicationReasonCodes.SendingUnconfirmed,
            })
            expect((await findApplication(stale.applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
            expect((await findApplication(accepted.applicationId))?.status).toBe(FopClosureApplicationStatuses.Accepted)
            expectPushed(MessageTemplateCodes.ApplicationUnconfirmed, unconfirmed)
        })

        it('should expire all the unconfirmed applications batch by batch', async () => {
            // Arrange
            const { batchDocumentsSize } = config.fopClosure.application
            const applications = [
                await seed({ status: FopClosureApplicationStatuses.Sending, statusDate: getUnconfirmedDate() }),
                await seed({ status: FopClosureApplicationStatuses.Sending, statusDate: getUnconfirmedDate() }),
            ]

            config.fopClosure.application.batchDocumentsSize = 1

            try {
                // Act
                await testEnv.run(activities.expireUnconfirmedApplications.bind(activities))
            } finally {
                config.fopClosure.application.batchDocumentsSize = batchDocumentsSize
            }

            // Assert
            const statuses = await Promise.all(
                applications.map(async ({ applicationId }) => (await findApplication(applicationId))?.status),
            )

            expect(statuses).toEqual([FopClosureApplicationStatuses.Expired, FopClosureApplicationStatuses.Expired])
        })
    })

    describe('cleanupFinishedApplications', () => {
        it('should remove for good the closed and cancelled records older than the retention period', async () => {
            // Arrange
            const closed = await seed({ status: FopClosureApplicationStatuses.Closed, statusDate: getExpiredRetentionDate() })
            const cancelled = await seed({ status: FopClosureApplicationStatuses.Cancelled, statusDate: getExpiredRetentionDate() })
            const freshClosed = await seed({
                status: FopClosureApplicationStatuses.Closed,
                statusDate: DateTime.utc().minus({ years: 1 }).toJSDate(),
            })
            const oldAccepted = await seed({ status: FopClosureApplicationStatuses.Accepted, statusDate: getExpiredRetentionDate() })

            // Act
            await testEnv.run(activities.cleanupFinishedApplications.bind(activities))

            // Assert
            expect(await findApplication(closed.applicationId)).toBeNull()
            expect(await findApplication(cancelled.applicationId)).toBeNull()
            expect((await findApplication(freshClosed.applicationId))?.status).toBe(FopClosureApplicationStatuses.Closed)
            expect((await findApplication(oldAccepted.applicationId))?.status).toBe(FopClosureApplicationStatuses.Accepted)
        })

        it('should remove all the outdated records batch by batch', async () => {
            // Arrange
            const { batchDocumentsSize } = config.fopClosure.application
            const applications = [
                await seed({ status: FopClosureApplicationStatuses.Closed, statusDate: getExpiredRetentionDate() }),
                await seed({ status: FopClosureApplicationStatuses.Cancelled, statusDate: getExpiredRetentionDate() }),
            ]

            config.fopClosure.application.batchDocumentsSize = 1

            try {
                // Act
                await testEnv.run(activities.cleanupFinishedApplications.bind(activities))
            } finally {
                config.fopClosure.application.batchDocumentsSize = batchDocumentsSize
            }

            // Assert
            const stored = await Promise.all(applications.map(async ({ applicationId }) => await findApplication(applicationId)))

            expect(stored).toEqual([null, null])
        })
    })
})

import { randomUUID } from 'node:crypto'

import { DeepMockProxy } from 'vitest-mock-extended'

import { CallOptions, clientCallOptions } from '@diia-inhouse/diia-app'

import { Types } from '@diia-inhouse/db'
import { DiiaSignaturePrivateClient, SignAlgo } from '@diia-inhouse/diia-signature-service-client'
import { ApiError } from '@diia-inhouse/errors'
import { FileClient } from '@diia-inhouse/file-service-client'
import { RedlockService } from '@diia-inhouse/redis'
import TestKit from '@diia-inhouse/test'
import {
    AppUserActionHeaders,
    DurationMs,
    HashedFile,
    HttpStatusCode,
    SignedItem,
    UserSession,
    grpcMetadataKeys,
} from '@diia-inhouse/types'
import { TemporalClient } from '@diia-inhouse/workflow/client'
import { WorkflowExecutionAlreadyStartedError } from '@diia-inhouse/workflow/common'

import SaveApplicationSignatureAction from '#actions/v1/fopClosure/saveApplicationSignature.js'
import { ActionResult } from '#actions/v1/fopClosure/saveApplicationSignature.types.js'

import { FinalScreenCodes, NextSteps, ProcessCodes } from '#services/fopClosure/fopClosure.types.js'

import { FopClosureApplication, FopClosureApplicationStatus, FopClosureApplicationStatuses } from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { dbUtils, findApplication } from '#tests/utils/dbUtils.js'
import { getApp } from '#tests/utils/getApp.js'
import { withSkippedSignatureVerification } from '#tests/utils/signatureVerification.js'

import { AppConfig } from '#configs/config.types.js'
import { PrivateEntrepreneurServicePublicClient } from '#generated/index.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'
import {
    FopClosureApplicationWorkflow,
    applicationSignedSignal,
    processFopClosureApplicationWorkflow,
} from '#worker/workflows/fopClosure/fopClosureApplication.js'

const applicationFileContent = Buffer.from('%PDF-1.7 fop-closure application')
const applicationNotFoundMessage = 'Application not found'
const applicationFileId = 'application-pdf-file-id'
const fileHash = 'application-file-hash'
const signature = 'application-file-signature'
const operationDataHash = 'operation-data-hash'
const operationDataSignature = 'operation-data-signature'
const applicationLockTtlMs = DurationMs.Second * 30
const expectedFinalScreen: ActionResult = { nextStep: NextSteps.FinalScreen, code: FinalScreenCodes.FopClosureSuccess }

function getApplicationData(session: UserSession, overrides: Partial<ApplicationData> = {}): ApplicationData {
    const { lName, fName, mName, itn, phoneNumber, email } = session.user

    return { lastName: lName, firstName: fName, middleName: mName, rnokpp: itn, phoneNumber, email, ...overrides }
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

describe(`Action ${SaveApplicationSignatureAction.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let privateEntrepreneurServiceClient: PrivateEntrepreneurServicePublicClient
    let fopClosureApplicationDataRepository: FopClosureApplicationDataRepository
    let diiaSignaturePrivateClient: DiiaSignaturePrivateClient
    let fileClient: FileClient
    let temporalClient: DeepMockProxy<TemporalClient>
    let config: AppConfig
    let redlock: RedlockService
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
        diiaSignaturePrivateClient = app.container.resolve<DiiaSignaturePrivateClient>('diiaSignaturePrivateClient')
        fileClient = app.container.resolve<FileClient>('fileClient')
        temporalClient = app.container.resolve('temporalClient') as DeepMockProxy<TemporalClient>
        config = app.container.resolve<AppConfig>('config')
        redlock = app.container.resolve<RedlockService>('redlock')
    })

    beforeEach(() => {
        cleanupIds = []
        cleanupDataIds = []
        vi.spyOn(fileClient, 'downloadFileV3').mockResolvedValue({ content: applicationFileContent })
        vi.spyOn(diiaSignaturePrivateClient, 'validateHashSignaturesV1').mockResolvedValue({ checkResults: [] })
    })

    afterEach(async () => {
        await dbUtils(app).fopClosureApplication.cleanupBy('applicationId', cleanupIds)
        await Promise.all(cleanupDataIds.map(async (dataId) => await fopClosureApplicationDataRepository.remove(dataId)))
    })

    const getApplicationFileName = (applicationId: string): string =>
        `${config.fopClosure.application.applicationFileName}-${applicationId}.pdf`

    const getOperationDataFileName = (applicationId: string): string =>
        `${config.fopClosure.application.applicationFileName}-${applicationId}.json`

    const getSignedItems = (applicationId: string): SignedItem[] => [
        { name: getApplicationFileName(applicationId), signature },
        { name: getOperationDataFileName(applicationId), signature: operationDataSignature },
    ]

    const seedApplication = async (
        session: UserSession,
        overrides: Partial<FopClosureApplication> = {},
        dataOverrides: Partial<ApplicationData> = {},
    ): Promise<FopClosureApplication> => {
        const applicationId = randomUUID()
        const hashedFiles: HashedFile[] = [
            { fileName: getApplicationFileName(applicationId), fileHash },
            { fileName: getOperationDataFileName(applicationId), fileHash: operationDataHash },
        ]
        const dataId = await fopClosureApplicationDataRepository.create(getApplicationData(session, { hashedFiles, ...dataOverrides }))

        cleanupDataIds.push(dataId)

        const seeded = await dbUtils(app).fopClosureApplication.seed.save({
            applicationId,
            userIdentifier: session.user.identifier,
            status: FopClosureApplicationStatuses.SignatureAwaiting,
            dataId,
            applicationFileId,
            ...overrides,
        })

        cleanupIds.push(seeded.applicationId)

        return seeded
    }

    const saveApplicationSignature = async (
        session: UserSession,
        headers: AppUserActionHeaders,
        applicationId: string,
        items: SignedItem[] = getSignedItems(applicationId),
    ): Promise<ActionResult> =>
        await privateEntrepreneurServiceClient.saveFopClosureApplicationSignature(
            { applicationId, signedItems: items },
            getCallOptions(session, headers),
        )

    const expectWorkflowSignalled = (applicationId: string): void => {
        const { draftTtlMs, statusTimeExpiredMs, retryIntervalMs } = config.fopClosure.application

        expect(temporalClient.workflow.signalWithStart).toHaveBeenCalledExactlyOnceWith(processFopClosureApplicationWorkflow, {
            args: [{ applicationId, draftTtlMs, statusTimeExpiredMs, retryIntervalMs }],
            workflowId: FopClosureApplicationWorkflow.getId(applicationId),
            taskQueue: config.temporal.taskQueue,
            workflowIdReusePolicy: 'REJECT_DUPLICATE',
            signal: applicationSignedSignal,
            signalArgs: [],
        })
    }

    describe('saving', () => {
        it('should validate the signatures by the hashes, store them, move the draft to sending and signal the workflow', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()
            const {
                publicServiceCode,
                signature: { documents, recipient },
            } = config.fopClosure

            const draft = await seedApplication(session)
            const { applicationId } = draft

            // Act
            const result = await saveApplicationSignature(session, headers, applicationId)

            // Assert
            const application = await findApplication(applicationId)

            expect(result).toEqual<ActionResult>(expectedFinalScreen)
            expect(application?.status).toBe(FopClosureApplicationStatuses.Sending)
            expect(application?.submittedAt).toBeInstanceOf(Date)
            expect(application?.statusHistory.map(({ status }) => status)).toEqual<FopClosureApplicationStatus[]>([
                FopClosureApplicationStatuses.SignatureAwaiting,
                FopClosureApplicationStatuses.Sending,
            ])
            expect(application?.statusHistory.at(-1)?.traceId).toEqual(expect.any(String))
            expect((await fopClosureApplicationDataRepository.getSafe(draft.dataId!))?.signedItems).toEqual<SignedItem[]>(
                getSignedItems(applicationId),
            )
            expect(fileClient.downloadFileV3).not.toHaveBeenCalled()
            expect(diiaSignaturePrivateClient.validateHashSignaturesV1).toHaveBeenCalledExactlyOnceWith({
                signAlgo: SignAlgo.DSTU4145_DSTU7564,
                publicService: publicServiceCode,
                documents,
                recipient,
                applicationId,
                files: [
                    { name: getApplicationFileName(applicationId), hash: fileHash, signature },
                    { name: getOperationDataFileName(applicationId), hash: operationDataHash, signature: operationDataSignature },
                ],
                user: {
                    identifier: session.user.identifier,
                    mobileUid: headers.mobileUid,
                    platformType: headers.platformType,
                    platformVersion: headers.platformVersion,
                },
            })
            expectWorkflowSignalled(applicationId)
        })

        it('should keep the application sending when the signal fails, so a repeated call delivers it', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedApplication(session)
            const { applicationId } = draft

            temporalClient.workflow.signalWithStart.mockRejectedValueOnce(
                new ApiError('Temporal is unavailable', HttpStatusCode.SERVICE_UNAVAILABLE),
            )

            // Act & Assert
            await expect(saveApplicationSignature(session, headers, applicationId)).rejects.toMatchObject({
                message: expect.stringContaining('Temporal is unavailable'),
            })
            expect((await findApplication(applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)

            const result = await saveApplicationSignature(session, headers, applicationId)

            expect(result).toEqual<ActionResult>(expectedFinalScreen)
            expect(temporalClient.workflow.signalWithStart).toHaveBeenCalledTimes(2)
            expect(diiaSignaturePrivateClient.validateHashSignaturesV1).toHaveBeenCalledOnce()
        })

        it('should return the final screen without restarting a finished workflow of the sending application', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedApplication(session)
            const { applicationId } = draft

            temporalClient.workflow.signalWithStart.mockRejectedValueOnce(
                new WorkflowExecutionAlreadyStartedError(
                    'Workflow execution already started',
                    FopClosureApplicationWorkflow.getId(applicationId),
                    'processFopClosureApplicationWorkflow',
                ),
            )

            // Act
            const result = await saveApplicationSignature(session, headers, applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(expectedFinalScreen)
            expect((await findApplication(applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
            expectWorkflowSignalled(applicationId)
        })
    })

    describe('repeated call', () => {
        it(`should return the final screen and signal again while the application is ${FopClosureApplicationStatuses.Sending}`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const application = await seedApplication(session, { status: FopClosureApplicationStatuses.Sending })

            // Act
            const result = await saveApplicationSignature(session, headers, application.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(expectedFinalScreen)
            expectWorkflowSignalled(application.applicationId)
            expect(diiaSignaturePrivateClient.validateHashSignaturesV1).not.toHaveBeenCalled()
        })

        it.each<{ status: FopClosureApplicationStatus }>([
            { status: FopClosureApplicationStatuses.Accepted },
            { status: FopClosureApplicationStatuses.Rejected },
            { status: FopClosureApplicationStatuses.Expired },
            { status: FopClosureApplicationStatuses.Closed },
        ])('should return the final screen without a signal when the application is $status', async ({ status }) => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const application = await seedApplication(session, { status })

            // Act
            const result = await saveApplicationSignature(session, headers, application.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(expectedFinalScreen)
            expect(temporalClient.workflow.signalWithStart).not.toHaveBeenCalled()
            expect((await findApplication(application.applicationId))?.status).toBe(status)
        })
    })

    describe('lock', () => {
        it('should save the signature under the application lock shared with the contacts and the hashes', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const application = await seedApplication(session, { status: FopClosureApplicationStatuses.Sending })

            vi.spyOn(redlock, 'lock')

            // Act
            await saveApplicationSignature(session, headers, application.applicationId)

            // Assert
            expect(redlock.lock).toHaveBeenCalledExactlyOnceWith(
                `fop_closure_application_${application.applicationId}`,
                applicationLockTtlMs,
            )
        })
    })

    describe('skip signature verification', () => {
        it('should save the signatures without the signature service', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedApplication(session)

            // Act
            const result = await withSkippedSignatureVerification(
                config,
                async () => await saveApplicationSignature(session, headers, draft.applicationId),
            )

            // Assert
            expect(result).toEqual<ActionResult>(expectedFinalScreen)
            expect((await findApplication(draft.applicationId))?.status).toBe(FopClosureApplicationStatuses.Sending)
            expect(diiaSignaturePrivateClient.validateHashSignaturesV1).not.toHaveBeenCalled()
            expectWorkflowSignalled(draft.applicationId)
        })
    })

    describe('status changed', () => {
        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode for a ${FopClosureApplicationStatuses.Cancelled} application`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const application = await seedApplication(session, { status: FopClosureApplicationStatuses.Cancelled })

            // Act
            const result = await saveApplicationSignature(session, headers, application.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.ApplicationStatusChanged })
            expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Cancelled)
            expect(diiaSignaturePrivateClient.validateHashSignaturesV1).not.toHaveBeenCalled()
            expect(temporalClient.workflow.signalWithStart).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode for a ${FopClosureApplicationStatuses.Draft} application before «Далі»`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedApplication(session, { status: FopClosureApplicationStatuses.Draft })

            // Act
            const result = await saveApplicationSignature(session, headers, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.ApplicationStatusChanged })
            expect((await findApplication(draft.applicationId))?.status).toBe(FopClosureApplicationStatuses.Draft)
            expect(diiaSignaturePrivateClient.validateHashSignaturesV1).not.toHaveBeenCalled()
            expect(temporalClient.workflow.signalWithStart).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode when «Далі» on the contacts screen removed the hashes of the signed PDF`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedApplication(session, {}, { hashedFiles: undefined })

            // Act
            const result = await saveApplicationSignature(session, headers, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.ApplicationStatusChanged })
            expect((await findApplication(draft.applicationId))?.status).toBe(FopClosureApplicationStatuses.SignatureAwaiting)
            expect((await fopClosureApplicationDataRepository.getSafe(draft.dataId!))?.signedItems).toBeUndefined()
            expect(diiaSignaturePrivateClient.validateHashSignaturesV1).not.toHaveBeenCalled()
            expect(temporalClient.workflow.signalWithStart).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode when the draft is cancelled during the signature validation`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedApplication(session)
            const { applicationId } = draft

            vi.spyOn(diiaSignaturePrivateClient, 'validateHashSignaturesV1').mockImplementationOnce(async () => {
                await dbUtils(app).fopClosureApplication.updateBy('applicationId', [applicationId], {
                    status: FopClosureApplicationStatuses.Cancelled,
                })

                return { checkResults: [] }
            })

            // Act
            const result = await saveApplicationSignature(session, headers, applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.ApplicationStatusChanged })
            expect((await findApplication(applicationId))?.status).toBe(FopClosureApplicationStatuses.Cancelled)
            expect(temporalClient.workflow.signalWithStart).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode when «Далі» on the contacts screen replaced the PDF meanwhile`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedApplication(session)
            const { applicationId } = draft

            vi.spyOn(diiaSignaturePrivateClient, 'validateHashSignaturesV1').mockImplementationOnce(async () => {
                await dbUtils(app).fopClosureApplication.updateBy('applicationId', [applicationId], {
                    applicationFileId: 'replaced-pdf-file-id',
                })

                return { checkResults: [] }
            })

            // Act
            const result = await saveApplicationSignature(session, headers, applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.ApplicationStatusChanged })
            expect(await findApplication(applicationId)).toMatchObject({
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                applicationFileId: 'replaced-pdf-file-id',
            })
            expect(temporalClient.workflow.signalWithStart).not.toHaveBeenCalled()
        })
    })

    describe('errors', () => {
        it('should not save the signature when the signature service rejects it', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedApplication(session)

            vi.spyOn(diiaSignaturePrivateClient, 'validateHashSignaturesV1').mockRejectedValueOnce(
                new ApiError('Signature is invalid', HttpStatusCode.UNPROCESSABLE_ENTITY),
            )

            // Act & Assert
            await expect(saveApplicationSignature(session, headers, draft.applicationId)).rejects.toMatchObject({
                message: expect.stringContaining('Signature is invalid'),
            })
            expect((await findApplication(draft.applicationId))?.status).toBe(FopClosureApplicationStatuses.SignatureAwaiting)
            expect((await fopClosureApplicationDataRepository.getSafe(draft.dataId!))?.signedItems).toBeUndefined()
            expect(temporalClient.workflow.signalWithStart).not.toHaveBeenCalled()
        })

        it('should not save the signature of an application that belongs to another user', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const otherSession = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedApplication(otherSession)

            // Act & Assert
            await expect(saveApplicationSignature(session, headers, draft.applicationId)).rejects.toMatchObject({
                message: expect.stringContaining(applicationNotFoundMessage),
            })
            expect((await findApplication(draft.applicationId))?.status).toBe(FopClosureApplicationStatuses.SignatureAwaiting)
        })

        it('should throw when the application file is missing', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedApplication(session, { applicationFileId: undefined })

            // Act & Assert
            await expect(saveApplicationSignature(session, headers, draft.applicationId)).rejects.toMatchObject({
                message: expect.stringContaining('Application file not found'),
            })
        })

        it.each([
            {
                case: 'a file name that was not hashed',
                getItems: (applicationId: string): SignedItem[] => [
                    { name: getApplicationFileName(applicationId), signature },
                    { name: 'other.pdf', signature },
                ],
                message: 'Signed file does not match a hashed file',
            },
            {
                case: 'more signed items than hashed files',
                getItems: (applicationId: string): SignedItem[] => [...getSignedItems(applicationId), { name: 'other.pdf', signature }],
                message: 'Number of signed files does not match the hashed files',
            },
            {
                case: 'no signature of the operation data',
                getItems: (applicationId: string): SignedItem[] => getSignedItems(applicationId).slice(0, 1),
                message: 'Number of signed files does not match the hashed files',
            },
            {
                case: 'a duplicated signed item',
                getItems: (applicationId: string): SignedItem[] => {
                    const applicationItems = getSignedItems(applicationId).slice(0, 1)

                    return [...applicationItems, ...applicationItems]
                },
                message: 'Number of signed files does not match the hashed files',
            },
        ])('should reject $case', async ({ getItems, message }) => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            const draft = await seedApplication(session)

            // Act & Assert
            await expect(
                saveApplicationSignature(session, headers, draft.applicationId, getItems(draft.applicationId)),
            ).rejects.toMatchObject({
                message: expect.stringContaining(message),
            })
            expect((await findApplication(draft.applicationId))?.status).toBe(FopClosureApplicationStatuses.SignatureAwaiting)
            expect(diiaSignaturePrivateClient.validateHashSignaturesV1).not.toHaveBeenCalled()
        })

        it.each([
            { case: 'an empty applicationId', applicationId: '', items: [{ name: 'application.pdf', signature }] },
            { case: 'empty signed items', applicationId: 'application-id', items: [] },
            {
                case: 'a signed item without the signature',
                applicationId: 'application-id',
                items: [{ name: 'application.pdf', signature: '' }],
            },
        ])('should reject $case before reaching the handler', async ({ applicationId, items }) => {
            // Arrange
            const session = testKit.session.getUserSession()
            const headers = testKit.session.getHeaders()

            // Act & Assert
            await expect(saveApplicationSignature(session, headers, applicationId, items)).rejects.toMatchObject({
                message: expect.stringContaining('validation'),
            })
        })
    })
})

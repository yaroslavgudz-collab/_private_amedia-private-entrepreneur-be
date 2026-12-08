import { DeepMockProxy } from 'vitest-mock-extended'

import { clientCallOptions } from '@diia-inhouse/diia-app'

import { Types } from '@diia-inhouse/db'
import { FileClient } from '@diia-inhouse/file-service-client'
import { RedlockService } from '@diia-inhouse/redis'
import TestKit from '@diia-inhouse/test'
import { DurationMs, UserSession } from '@diia-inhouse/types'
import { TemporalClient } from '@diia-inhouse/workflow/client'

import CancelApplicationAction from '#actions/v1/fopClosure/cancelApplication.js'
import { ActionResult } from '#actions/v1/fopClosure/cancelApplication.types.js'

import { ProcessCodes } from '#services/fopClosure/fopClosure.types.js'

import {
    FopClosureApplication,
    FopClosureApplicationReasonCodes,
    FopClosureApplicationStatuses,
} from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { dbUtils, findApplication } from '#tests/utils/dbUtils.js'
import {
    getExpectedCancellationBlock,
    getExpectedCancellationBottomGroup,
    getExpectedFinalTopGroup,
} from '#tests/utils/designSystem/fopClosure.js'
import { getExpectedProcessCodeView } from '#tests/utils/designSystem/shared.js'
import { getApp } from '#tests/utils/getApp.js'

import { PrivateEntrepreneurServicePublicClient } from '#generated/index.js'
import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'
import { FopClosureApplicationWorkflow, applicationCancelledSignal } from '#worker/workflows/fopClosure/fopClosureApplication.js'

const applicationNotFoundMessage = 'Application not found'
const applicationFileId = 'application-pdf-file-id'
const applicationLockTtlMs = DurationMs.Second * 30

function getApplicationData(session: UserSession): ApplicationData {
    const { lName, fName, mName, itn, phoneNumber, email } = session.user

    return { lastName: lName, firstName: fName, middleName: mName, rnokpp: itn, phoneNumber, email }
}

function getExpectedCancelledScreen(): ActionResult {
    return {
        topGroup: getExpectedFinalTopGroup(),
        body: [],
        centeredBody: [getExpectedCancellationBlock()],
        bottomGroup: getExpectedCancellationBottomGroup(),
    }
}

describe(`Action ${CancelApplicationAction.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let privateEntrepreneurServiceClient: PrivateEntrepreneurServicePublicClient
    let fopClosureApplicationRepository: FopClosureApplicationRepository
    let fopClosureApplicationDataRepository: FopClosureApplicationDataRepository
    let fileClient: FileClient
    let temporalClient: DeepMockProxy<TemporalClient>
    let redlock: RedlockService
    let testKit: TestKit
    let signalSpy: ReturnType<typeof vi.fn<() => Promise<void>>>
    let cleanupIds: string[] = []
    let cleanupDataIds: Types.ObjectId[] = []

    beforeAll(async () => {
        app = await getApp()
        testKit = app.container.resolve('testKit')
        privateEntrepreneurServiceClient = app.container.resolve('privateEntrepreneurServiceClient')
        fopClosureApplicationRepository = app.container.resolve<FopClosureApplicationRepository>('fopClosureApplicationRepository')
        fopClosureApplicationDataRepository = app.container.resolve<FopClosureApplicationDataRepository>(
            'fopClosureApplicationDataRepository',
        )
        fileClient = app.container.resolve<FileClient>('fileClient')
        temporalClient = app.container.resolve('temporalClient') as DeepMockProxy<TemporalClient>
        redlock = app.container.resolve<RedlockService>('redlock')
    })

    beforeEach(() => {
        cleanupIds = []
        cleanupDataIds = []
        signalSpy = vi.fn<() => Promise<void>>().mockResolvedValue(undefined)
        temporalClient.workflow.getHandle.mockReturnValue({ signal: signalSpy } as unknown as ReturnType<
            TemporalClient['workflow']['getHandle']
        >)
        vi.spyOn(fileClient, 'deleteStorageFile').mockResolvedValue({})
    })

    afterEach(async () => {
        await dbUtils(app).fopClosureApplication.cleanupBy('applicationId', cleanupIds)
        await Promise.all(cleanupDataIds.map(async (dataId) => await fopClosureApplicationDataRepository.remove(dataId)))
    })

    const seedData = async (session: UserSession): Promise<Types.ObjectId> => {
        const dataId = await fopClosureApplicationDataRepository.create(getApplicationData(session))

        cleanupDataIds.push(dataId)

        return dataId
    }

    const seed = async (userIdentifier: string, overrides: Partial<FopClosureApplication> = {}): Promise<FopClosureApplication> => {
        const seeded = await dbUtils(app).fopClosureApplication.seed.save({
            userIdentifier,
            status: FopClosureApplicationStatuses.Draft,
            ...overrides,
        })

        cleanupIds.push(seeded.applicationId)

        return seeded
    }

    const seedDraft = async (session: UserSession, overrides: Partial<FopClosureApplication> = {}): Promise<FopClosureApplication> =>
        await seed(session.user.identifier, { dataId: await seedData(session), applicationFileId, ...overrides })

    const cancel = async (session: UserSession, applicationId: string, force?: boolean): Promise<ActionResult> =>
        await privateEntrepreneurServiceClient.cancelFopClosureApplication({ applicationId, force }, clientCallOptions({ session }))

    describe('confirmation', () => {
        it(`should return ${ProcessCodes.CancelApplicationConfirmation} processCode and keep the draft when force is omitted`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session)

            // Act
            const result = await cancel(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.CancelApplicationConfirmation))
            expect((await findApplication(draft.applicationId))?.status).toBe(FopClosureApplicationStatuses.Draft)
            expect(temporalClient.workflow.getHandle).not.toHaveBeenCalled()
        })

        it('should keep the draft when force is explicitly false', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session)

            // Act
            const result = await cancel(session, draft.applicationId, false)

            // Assert
            expect(result.processCode).toBe(ProcessCodes.CancelApplicationConfirmation)
            expect((await findApplication(draft.applicationId))?.status).toBe(FopClosureApplicationStatuses.Draft)
        })
    })

    describe('cancellation', () => {
        it.each([
            { status: FopClosureApplicationStatuses.Draft, reasonCode: FopClosureApplicationReasonCodes.CancelledDraft },
            {
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                reasonCode: FopClosureApplicationReasonCodes.CancelledSignatureAwaiting,
            },
        ])(
            'should cancel the $status application with $reasonCode, remove its file and data, signal its workflow and return the cancelled screen',
            async ({ status, reasonCode }) => {
                // Arrange
                const session = testKit.session.getUserSession()

                const draft = await seedDraft(session, { status })

                // Act
                const result = await cancel(session, draft.applicationId, true)

                // Assert
                const stored = await findApplication(draft.applicationId)

                expect(result).toEqual<ActionResult>(getExpectedCancelledScreen())
                expect(stored).toMatchObject({ status: FopClosureApplicationStatuses.Cancelled, reasonCode })
                expect(stored?.applicationFileId).toBeUndefined()
                expect(stored?.dataId).toBeUndefined()
                expect(await fopClosureApplicationDataRepository.getSafe(draft.dataId!)).toBeUndefined()
                expect(fileClient.deleteStorageFile).toHaveBeenCalledExactlyOnceWith({ id: applicationFileId })
                expect(temporalClient.workflow.getHandle).toHaveBeenCalledExactlyOnceWith(
                    FopClosureApplicationWorkflow.getId(draft.applicationId),
                )
                expect(signalSpy).toHaveBeenCalledExactlyOnceWith(applicationCancelledSignal)
            },
        )

        it('should cancel the draft even when its workflow can no longer be signalled', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session)

            signalSpy.mockRejectedValueOnce(new Error('workflow not found'))

            // Act
            const result = await cancel(session, draft.applicationId, true)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedCancelledScreen())
            expect((await findApplication(draft.applicationId))?.status).toBe(FopClosureApplicationStatuses.Cancelled)
        })

        it('should cancel the draft and remove its data even when the file cannot be deleted', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session)

            vi.mocked(fileClient.deleteStorageFile).mockRejectedValueOnce(new Error('file service unavailable'))

            // Act
            const result = await cancel(session, draft.applicationId, true)

            // Assert
            const stored = await findApplication(draft.applicationId)

            expect(result).toEqual<ActionResult>(getExpectedCancelledScreen())
            expect(stored?.status).toBe(FopClosureApplicationStatuses.Cancelled)
            expect(stored?.applicationFileId).toBeUndefined()
            expect(await fopClosureApplicationDataRepository.getSafe(draft.dataId!)).toBeUndefined()
            expect(signalSpy).toHaveBeenCalledExactlyOnceWith(applicationCancelledSignal)
        })

        it('should not touch another application of the same user', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const other = await seed(session.user.identifier, { status: FopClosureApplicationStatuses.Accepted })
            const draft = await seedDraft(session)

            // Act
            await cancel(session, draft.applicationId, true)

            // Assert
            expect((await findApplication(other.applicationId))?.status).toBe(FopClosureApplicationStatuses.Accepted)
        })
    })

    describe('status changed', () => {
        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode for an already cancelled application`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const application = await seed(session.user.identifier, { status: FopClosureApplicationStatuses.Cancelled })

            // Act
            const result = await cancel(session, application.applicationId, true)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.ApplicationStatusChanged))
            expect((await findApplication(application.applicationId))?.status).toBe(FopClosureApplicationStatuses.Cancelled)
            expect(temporalClient.workflow.getHandle).not.toHaveBeenCalled()
        })

        it('should prefer the status change over the confirmation for a non-draft application', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const application = await seed(session.user.identifier, { status: FopClosureApplicationStatuses.Sending })

            // Act
            const result = await cancel(session, application.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.ApplicationStatusChanged))
        })

        it.each([
            FopClosureApplicationStatuses.Sending,
            FopClosureApplicationStatuses.Accepted,
            FopClosureApplicationStatuses.Rejected,
            FopClosureApplicationStatuses.Expired,
            FopClosureApplicationStatuses.Closed,
        ])(
            `should return ${ProcessCodes.ApplicationStatusChanged} processCode and keep the %s application on a forced cancellation`,
            async (status) => {
                // Arrange
                const session = testKit.session.getUserSession()

                const application = await seedDraft(session, { status })

                // Act
                const result = await cancel(session, application.applicationId, true)

                // Assert
                expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.ApplicationStatusChanged))
                expect(await findApplication(application.applicationId)).toMatchObject({
                    status,
                    applicationFileId,
                    dataId: application.dataId,
                })
                expect(await fopClosureApplicationDataRepository.getSafe(application.dataId!)).toEqual<ApplicationData>(
                    getApplicationData(session),
                )
                expect(fileClient.deleteStorageFile).not.toHaveBeenCalled()
                expect(temporalClient.workflow.getHandle).not.toHaveBeenCalled()
            },
        )

        it('should keep the file and data of a draft whose status changed meanwhile', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session)

            vi.spyOn(fopClosureApplicationRepository, 'markAsCancelledByApplicant').mockResolvedValueOnce(null)

            // Act
            const result = await cancel(session, draft.applicationId, true)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.ApplicationStatusChanged))
            expect(await fopClosureApplicationDataRepository.getSafe(draft.dataId!)).toEqual<ApplicationData>(getApplicationData(session))
            expect(fileClient.deleteStorageFile).not.toHaveBeenCalled()
            expect(temporalClient.workflow.getHandle).not.toHaveBeenCalled()
        })
    })

    describe('lock', () => {
        it('should cancel the draft under the application lock shared with the contacts, the hashes and the signature', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session)

            vi.spyOn(redlock, 'lock')

            // Act
            await cancel(session, draft.applicationId, true)

            // Assert
            expect(redlock.lock).toHaveBeenCalledExactlyOnceWith(`fop_closure_application_${draft.applicationId}`, applicationLockTtlMs)
        })
    })

    describe('access', () => {
        it('should not cancel a draft that belongs to another user', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const otherSession = testKit.session.getUserSession()

            const draft = await seedDraft(otherSession)

            // Act & Assert
            await expect(cancel(session, draft.applicationId, true)).rejects.toMatchObject({
                message: expect.stringContaining(applicationNotFoundMessage),
            })
            expect((await findApplication(draft.applicationId))?.status).toBe(FopClosureApplicationStatuses.Draft)
        })

        it('should reject an unknown applicationId', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            // Act & Assert
            await expect(cancel(session, '00000000-0000-0000-0000-000000000000', true)).rejects.toMatchObject({
                message: expect.stringContaining(applicationNotFoundMessage),
            })
        })

        it('should reject an empty applicationId before reaching the handler', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            // Act & Assert
            await expect(cancel(session, '', true)).rejects.toMatchObject({
                message: expect.stringContaining('validation'),
            })
        })
    })
})

import { randomUUID } from 'node:crypto'
import path from 'node:path'

import { DurationMs } from '@diia-inhouse/types'
import { ApplicationFailure, Client } from '@diia-inhouse/workflow/client'
import { TestWorkflowEnvironment, mockActivities } from '@diia-inhouse/workflow/testing'
import { Worker, WorkerOptions, instantiateActivities } from '@diia-inhouse/workflow/worker'

import { FopClosureApplicationExpiredReasonCode, FopClosureApplicationReasonCodes } from '#models/fopClosureApplication.types.js'

import { getApp } from '#tests/utils/getApp.js'

import { ActivityFailureTypes, SubmitApplicationResult } from '#worker/activities/fopClosure/application.types.js'
import { workerActivities } from '#worker/activities/index.js'
import { startFopClosureApplicationsTtlWorkflow } from '#worker/workflows/fopClosure/applicationsTtl.js'
import {
    applicationCancelledSignal,
    applicationSignedSignal,
    processFopClosureApplicationWorkflow,
} from '#worker/workflows/fopClosure/fopClosureApplication.js'
import {
    FopClosureApplicationWorkflowParams,
    FopClosureApplicationWorkflowResult,
    WorkflowStatuses,
} from '#worker/workflows/fopClosure/fopClosureApplication.types.js'

type WorkflowHandle = Awaited<ReturnType<Client['workflow']['start']>>

type ActivityOverrides = Parameters<typeof mockActivities<typeof workerActivities>>[0]['fopClosureApplication']

const opId = 101
const rejectionReason = 'rejection reason from the registry'

const acceptedResult: SubmitApplicationResult = { isAccepted: true, opId }

const succeed = async (): Promise<void> => {}

const failWith = (message: string) => async (): Promise<never> => {
    throw new Error(message)
}

const succeedWithAcceptedResult = async (): Promise<SubmitApplicationResult> => acceptedResult

const signAndWait = async (handle: WorkflowHandle): Promise<FopClosureApplicationWorkflowResult> => {
    await handle.signal(applicationSignedSignal)

    return (await handle.result()) as FopClosureApplicationWorkflowResult
}

describe(`Workflow ${processFopClosureApplicationWorkflow.name}`, () => {
    let testEnv: TestWorkflowEnvironment
    let client: Client
    let workerOptions: WorkerOptions
    let activities: WorkerOptions['activities']
    let app: Awaited<ReturnType<typeof getApp>>

    const workflowsPath = path.join(process.cwd(), 'src/worker/workflows/index.ts')

    beforeAll(async () => {
        app = await getApp()
        testEnv = await TestWorkflowEnvironment.createTimeSkipping()
        client = testEnv.client
        activities = instantiateActivities(app, workerActivities)
        workerOptions = { connection: testEnv.nativeConnection, taskQueue: 'fop-closure-test', workflowsPath, activities }
    })

    afterAll(async () => {
        await testEnv?.teardown()
    })

    const createActivities = (overrides: ActivityOverrides = {}): WorkerOptions['activities'] => ({
        ...activities,
        ...mockActivities<typeof workerActivities>({
            fopClosureApplication: {
                cancelExpiredDraft: async () => true,
                getSubmittedAt: async () => null,
                submitApplication: async () => acceptedResult,
                acceptApplication: async () => {},
                rejectApplication: async () => {},
                expireApplication: async () => {},
                fetchExtract: async () => {},
                cancelOutdatedDrafts: async () => {},
                closeOutdatedApplications: async () => {},
                resumeSendingApplications: async () => {},
                expireUnconfirmedApplications: async () => {},
                cleanupFinishedApplications: async () => {},
                ...overrides,
            },
        }),
    })

    const runWorkflow = async (
        activitiesForTest: WorkerOptions['activities'],
        run: (handle: WorkflowHandle) => Promise<FopClosureApplicationWorkflowResult>,
        params: Partial<FopClosureApplicationWorkflowParams> = {},
    ): Promise<FopClosureApplicationWorkflowResult> => {
        const taskQueue = `fop-closure-test-${randomUUID()}`
        const worker = await Worker.create({ ...workerOptions, taskQueue, activities: activitiesForTest })

        return await worker.runUntil(async () => {
            const handle = await client.workflow.start(processFopClosureApplicationWorkflow, {
                taskQueue,
                workflowId: `test-fop-closure-${randomUUID()}`,
                args: [
                    {
                        applicationId: randomUUID(),
                        draftTtlMs: DurationMs.Day,
                        statusTimeExpiredMs: DurationMs.Day,
                        retryIntervalMs: DurationMs.Hour,
                        ...params,
                    },
                ],
            })

            return await run(handle)
        })
    }

    const runTtlWorkflow = async (activitiesForTest: WorkerOptions['activities']): Promise<void> => {
        const taskQueue = `fop-closure-ttl-${randomUUID()}`
        const worker = await Worker.create({ ...workerOptions, taskQueue, activities: activitiesForTest })

        await worker.runUntil(async () => {
            const handle = await client.workflow.start(startFopClosureApplicationsTtlWorkflow, {
                taskQueue,
                workflowId: `test-fop-closure-ttl-${randomUUID()}`,
                args: [],
            })

            await handle.result()
        })
    }

    describe('draft phase', () => {
        it('should cancel the expired draft and finish without a status when the ttl passes', async () => {
            // Arrange
            let cancelCalled = false
            let submitCalled = false

            // Act
            const result = await runWorkflow(
                createActivities({
                    cancelExpiredDraft: async () => {
                        cancelCalled = true

                        return true
                    },
                    submitApplication: async () => {
                        submitCalled = true

                        return acceptedResult
                    },
                }),
                async (handle) => (await handle.result()) as FopClosureApplicationWorkflowResult,
            )

            // Assert
            expect({ result, cancelCalled, submitCalled }).toEqual({ result: { status: null }, cancelCalled: true, submitCalled: false })
        })

        it('should finish without touching the draft when it is cancelled by the applicant', async () => {
            // Arrange
            let cancelCalled = false

            // Act
            const result = await runWorkflow(
                createActivities({
                    cancelExpiredDraft: async () => {
                        cancelCalled = true

                        return true
                    },
                }),
                async (handle) => {
                    await handle.signal(applicationCancelledSignal)

                    return (await handle.result()) as FopClosureApplicationWorkflowResult
                },
            )

            // Assert
            expect({ result, cancelCalled }).toEqual({ result: { status: null }, cancelCalled: false })
        })

        it('should proceed to submission when the draft was signed while the ttl activity was running', async () => {
            // Arrange
            let submitCalled = false

            // Act
            const result = await runWorkflow(
                createActivities({
                    cancelExpiredDraft: async () => false,
                    submitApplication: async () => {
                        submitCalled = true

                        return acceptedResult
                    },
                }),
                async (handle) => (await handle.result()) as FopClosureApplicationWorkflowResult,
            )

            // Assert
            expect({ submitCalled, result }).toEqual({ submitCalled: true, result: { status: WorkflowStatuses.Accepted } })
        })
    })

    describe('submission phase', () => {
        it('should accept the application with the registration action id and fetch the extract by the application id', async () => {
            // Arrange
            const applicationId = randomUUID()
            const seen: { acceptedOpId?: number; extractApplicationId?: string } = {}

            // Act
            const result = await runWorkflow(
                createActivities({
                    acceptApplication: async ({ opId: acceptedOpId }) => {
                        seen.acceptedOpId = acceptedOpId
                    },
                    fetchExtract: async ({ applicationId: extractApplicationId }) => {
                        seen.extractApplicationId = extractApplicationId
                    },
                }),
                signAndWait,
                { applicationId },
            )

            // Assert
            expect({ result, seen }).toEqual({
                result: { status: WorkflowStatuses.Accepted },
                seen: { acceptedOpId: opId, extractApplicationId: applicationId },
            })
        })

        it('should try to fetch the extract only once and still finish as accepted', async () => {
            // Arrange
            let attempts = 0

            // Act
            const result = await runWorkflow(
                createActivities({
                    fetchExtract: async () => {
                        attempts += 1

                        throw new Error('EDR extract is not ready')
                    },
                }),
                signAndWait,
            )

            // Assert
            expect({ result, attempts }).toEqual({ result: { status: WorkflowStatuses.Accepted }, attempts: 1 })
        })

        it('should reject the application with the registry reason without a retry', async () => {
            // Arrange
            let attempts = 0
            let rejectedWith: string | undefined
            let acceptCalled = false

            // Act
            const result = await runWorkflow(
                createActivities({
                    submitApplication: async () => {
                        attempts += 1

                        return { isAccepted: false, isRejected: true, rejectionReason }
                    },
                    rejectApplication: async ({ rejectionReason: reason }) => {
                        rejectedWith = reason
                    },
                    acceptApplication: async () => {
                        acceptCalled = true
                    },
                }),
                signAndWait,
            )

            // Assert
            expect({ result, attempts, rejectedWith, acceptCalled }).toEqual({
                result: { status: WorkflowStatuses.Rejected },
                attempts: 1,
                rejectedWith: rejectionReason,
                acceptCalled: false,
            })
        })

        it('should retry a technical submission failure until it succeeds', async () => {
            // Arrange
            const outcomes = [
                failWith('EDR is temporarily unavailable'),
                failWith('EDR is temporarily unavailable'),
                succeedWithAcceptedResult,
            ]
            let attempts = 0
            let acceptCalled = false

            // Act
            await runWorkflow(
                createActivities({
                    submitApplication: async () => {
                        const outcome = outcomes[attempts]

                        attempts += 1

                        return await outcome()
                    },
                    acceptApplication: async () => {
                        acceptCalled = true
                    },
                }),
                signAndWait,
            )

            // Assert
            expect({ attempts, acceptCalled }).toEqual({ attempts: 3, acceptCalled: true })
        })

        it(`should expire the application with ${FopClosureApplicationReasonCodes.SendingUnconfirmed} when the registry does not answer within the budget`, async () => {
            // Arrange
            let expiredWith: FopClosureApplicationExpiredReasonCode | undefined
            let acceptCalled = false

            // Act
            const result = await runWorkflow(
                createActivities({
                    submitApplication: failWith('EDR is unavailable'),
                    expireApplication: async ({ reasonCode }) => {
                        expiredWith = reasonCode
                    },
                    acceptApplication: async () => {
                        acceptCalled = true
                    },
                }),
                signAndWait,
            )

            // Assert
            expect({ result, expiredWith, acceptCalled }).toEqual({
                result: { status: WorkflowStatuses.Expired },
                expiredWith: FopClosureApplicationReasonCodes.SendingUnconfirmed,
                acceptCalled: false,
            })
        })

        it.each([
            { name: 'the application data is missing', type: ActivityFailureTypes.MissingApplicationData },
            { name: 'the registry did not register the application', type: ActivityFailureTypes.SubmissionFailed },
        ])(`should expire the application with ${FopClosureApplicationReasonCodes.SendingFailed} at once when $name`, async ({ type }) => {
            // Arrange
            let attempts = 0
            let expiredWith: FopClosureApplicationExpiredReasonCode | undefined

            // Act
            await runWorkflow(
                createActivities({
                    submitApplication: async () => {
                        attempts += 1

                        throw ApplicationFailure.nonRetryable('Submission is impossible', type)
                    },
                    expireApplication: async ({ reasonCode }) => {
                        expiredWith = reasonCode
                    },
                }),
                signAndWait,
            )

            // Assert
            expect({ attempts, expiredWith }).toEqual({ attempts: 1, expiredWith: FopClosureApplicationReasonCodes.SendingFailed })
        })

        it(`should expire the application with ${FopClosureApplicationReasonCodes.SendingUnconfirmed} at once when the registry result is unknown`, async () => {
            // Arrange
            let attempts = 0
            let expiredWith: FopClosureApplicationExpiredReasonCode | undefined

            // Act
            const result = await runWorkflow(
                createActivities({
                    submitApplication: async () => {
                        attempts += 1

                        throw ApplicationFailure.nonRetryable('Submission result is unknown', ActivityFailureTypes.SubmissionUnconfirmed)
                    },
                    expireApplication: async ({ reasonCode }) => {
                        expiredWith = reasonCode
                    },
                }),
                signAndWait,
            )

            // Assert
            expect({ result, attempts, expiredWith }).toEqual({
                result: { status: WorkflowStatuses.Expired },
                attempts: 1,
                expiredWith: FopClosureApplicationReasonCodes.SendingUnconfirmed,
            })
        })

        it('should finish without a status and without the expiry when the application is no longer sending', async () => {
            // Arrange
            let expireCalled = false

            // Act
            const result = await runWorkflow(
                createActivities({
                    submitApplication: async () => {
                        throw ApplicationFailure.nonRetryable('Application is not sending', ActivityFailureTypes.ApplicationNotSending)
                    },
                    expireApplication: async () => {
                        expireCalled = true
                    },
                }),
                signAndWait,
            )

            // Assert
            expect({ result, expireCalled }).toEqual({ result: { status: null }, expireCalled: false })
        })

        it('should count the submission budget from the move to sending', async () => {
            // Arrange
            const submittedAt = (await testEnv.currentTimeMs()) - DurationMs.Hour * 22
            let attempts = 0
            let expiredWith: FopClosureApplicationExpiredReasonCode | undefined

            // Act
            await runWorkflow(
                createActivities({
                    getSubmittedAt: async () => submittedAt,
                    submitApplication: async () => {
                        attempts += 1

                        throw new Error('EDR is unavailable')
                    },
                    expireApplication: async ({ reasonCode }) => {
                        expiredWith = reasonCode
                    },
                }),
                signAndWait,
                { statusTimeExpiredMs: DurationMs.Day, retryIntervalMs: DurationMs.Hour },
            )

            // Assert
            expect({ attempts, expiredWith }).toEqual({ attempts: 2, expiredWith: FopClosureApplicationReasonCodes.SendingUnconfirmed })
        })

        it(`should expire the application with ${FopClosureApplicationReasonCodes.SendingUnconfirmed} without a submission when the budget ran out before it`, async () => {
            // Arrange
            const submittedAt = (await testEnv.currentTimeMs()) - DurationMs.Day - DurationMs.Hour
            let submitCalled = false
            let expiredWith: FopClosureApplicationExpiredReasonCode | undefined

            // Act
            const result = await runWorkflow(
                createActivities({
                    getSubmittedAt: async () => submittedAt,
                    submitApplication: async () => {
                        submitCalled = true

                        return acceptedResult
                    },
                    expireApplication: async ({ reasonCode }) => {
                        expiredWith = reasonCode
                    },
                }),
                signAndWait,
                { statusTimeExpiredMs: DurationMs.Day },
            )

            // Assert
            expect({ result, submitCalled, expiredWith }).toEqual({
                result: { status: WorkflowStatuses.Expired },
                submitCalled: false,
                expiredWith: FopClosureApplicationReasonCodes.SendingUnconfirmed,
            })
        })
    })

    describe('result phase', () => {
        it('should finish right after the result without waiting for the closing period', async () => {
            // Arrange
            let elapsedMs = Number.NaN

            // Act
            await runWorkflow(createActivities(), async (handle) => {
                const workflowResult = await signAndWait(handle)
                const { startTime, closeTime } = await handle.describe()

                elapsedMs = Number(closeTime) - Number(startTime)

                return workflowResult
            })

            // Assert
            expect(elapsedMs).toBeLessThan(DurationMs.Hour)
        })

        it('should retry a failing lifecycle activity until the database is back instead of dropping the application', async () => {
            // Arrange
            const outcomes = [...Array.from({ length: 5 }, () => failWith('MongoDB is temporarily unavailable')), succeed]
            let attempts = 0

            // Act
            const result = await runWorkflow(
                createActivities({
                    acceptApplication: async () => {
                        const outcome = outcomes[attempts]

                        attempts += 1

                        await outcome()
                    },
                }),
                signAndWait,
            )

            // Assert
            expect({ attempts, result }).toEqual({ attempts: 6, result: { status: WorkflowStatuses.Accepted } })
        })

        it('should retry reading the submission start until the database is back', async () => {
            // Arrange
            const outcomes = [...Array.from({ length: 5 }, () => failWith('MongoDB is temporarily unavailable')), succeed]
            let attempts = 0

            // Act
            const result = await runWorkflow(
                createActivities({
                    getSubmittedAt: async () => {
                        const outcome = outcomes[attempts]

                        attempts += 1

                        await outcome()

                        return null
                    },
                }),
                signAndWait,
            )

            // Assert
            expect({ attempts, result }).toEqual({ attempts: 6, result: { status: WorkflowStatuses.Accepted } })
        })
    })

    describe('applications ttl schedule', () => {
        it('should run every schedule task once per tick', async () => {
            // Arrange
            const calls = {
                cancelOutdatedDrafts: 0,
                closeOutdatedApplications: 0,
                resumeSendingApplications: 0,
                expireUnconfirmedApplications: 0,
                cleanupFinishedApplications: 0,
            }

            // Act
            await runTtlWorkflow(
                createActivities({
                    cancelOutdatedDrafts: async () => {
                        calls.cancelOutdatedDrafts += 1
                    },
                    closeOutdatedApplications: async () => {
                        calls.closeOutdatedApplications += 1
                    },
                    resumeSendingApplications: async () => {
                        calls.resumeSendingApplications += 1
                    },
                    expireUnconfirmedApplications: async () => {
                        calls.expireUnconfirmedApplications += 1
                    },
                    cleanupFinishedApplications: async () => {
                        calls.cleanupFinishedApplications += 1
                    },
                }),
            )

            // Assert
            expect(calls).toEqual({
                cancelOutdatedDrafts: 1,
                closeOutdatedApplications: 1,
                resumeSendingApplications: 1,
                expireUnconfirmedApplications: 1,
                cleanupFinishedApplications: 1,
            })
        })

        it('should run the other tasks even when one of them fails, without a retry', async () => {
            // Arrange
            const calls = {
                cancelOutdatedDrafts: 0,
                closeOutdatedApplications: 0,
                resumeSendingApplications: 0,
                expireUnconfirmedApplications: 0,
                cleanupFinishedApplications: 0,
            }

            // Act
            await runTtlWorkflow(
                createActivities({
                    cancelOutdatedDrafts: async () => {
                        calls.cancelOutdatedDrafts += 1

                        throw new Error('MongoDB is temporarily unavailable')
                    },
                    closeOutdatedApplications: async () => {
                        calls.closeOutdatedApplications += 1
                    },
                    resumeSendingApplications: async () => {
                        calls.resumeSendingApplications += 1

                        throw new Error('Temporal is temporarily unavailable')
                    },
                    expireUnconfirmedApplications: async () => {
                        calls.expireUnconfirmedApplications += 1
                    },
                    cleanupFinishedApplications: async () => {
                        calls.cleanupFinishedApplications += 1
                    },
                }),
            )

            // Assert
            expect(calls).toEqual({
                cancelOutdatedDrafts: 1,
                closeOutdatedApplications: 1,
                resumeSendingApplications: 1,
                expireUnconfirmedApplications: 1,
                cleanupFinishedApplications: 1,
            })
        })
    })
})

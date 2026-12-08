import { clientCallOptions } from '@diia-inhouse/diia-app'

import { Types } from '@diia-inhouse/db'
import { FileClient } from '@diia-inhouse/file-service-client'
import { RedlockService } from '@diia-inhouse/redis'
import { SupergenClient } from '@diia-inhouse/super-gen-client'
import TestKit from '@diia-inhouse/test'
import { DurationMs, UserSession } from '@diia-inhouse/types'

import SaveApplicationContactsAction from '#actions/v1/fopClosure/saveApplicationContacts.js'
import { ActionResult } from '#actions/v1/fopClosure/saveApplicationContacts.types.js'

import { NextSteps, ProcessCodes } from '#services/fopClosure/fopClosure.types.js'

import { FopClosureApplication, FopClosureApplicationStatuses } from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { dbUtils, findApplication } from '#tests/utils/dbUtils.js'
import { getExpectedContactsInputBlockOrg } from '#tests/utils/designSystem/fopClosure.js'
import { getApp } from '#tests/utils/getApp.js'

import { AppConfig } from '#configs/config.types.js'
import { PrivateEntrepreneurServicePublicClient } from '#generated/index.js'
import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'

const applicationNotFoundMessage = 'Application not found'
const supergenErrorMessage = 'SuperGen is unavailable'
const sessionPhoneNumber = '+380670000000'
const sessionEmail = 'session@example.com'
const phoneNumber = '380950050505'
const storedPhoneNumber = '+380950050505'
const email = 'applicant@example.com'
const newFileId = 'new-pdf-file-id'
const previousFileId = 'previous-pdf-file-id'
const applicationLockTtlMs = DurationMs.Second * 30

function getApplicationData(session: UserSession): ApplicationData {
    const { lName, fName, mName, itn } = session.user

    return {
        lastName: lName,
        firstName: fName,
        middleName: mName,
        rnokpp: itn,
        phoneNumber: sessionPhoneNumber,
        email: sessionEmail,
        hashedFiles: [{ fileName: 'application.pdf', fileHash: 'pdf-hash' }],
    }
}

describe(`Action ${SaveApplicationContactsAction.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let privateEntrepreneurServiceClient: PrivateEntrepreneurServicePublicClient
    let fopClosureApplicationRepository: FopClosureApplicationRepository
    let fopClosureApplicationDataRepository: FopClosureApplicationDataRepository
    let fileClient: FileClient
    let supergenClient: SupergenClient
    let redlock: RedlockService
    let config: AppConfig
    let testKit: TestKit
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
        supergenClient = app.container.resolve<SupergenClient>('supergenClient')
        redlock = app.container.resolve<RedlockService>('redlock')
        config = app.container.resolve<AppConfig>('config')
    })

    beforeEach(() => {
        cleanupIds = []
        cleanupDataIds = []
        vi.spyOn(supergenClient, 'createPdf').mockResolvedValue({ file: Buffer.from('pdf').toString('base64') })
        vi.spyOn(fileClient, 'uploadPrivateFile').mockResolvedValue({ id: newFileId })
        vi.spyOn(fileClient, 'deleteStorageFile').mockResolvedValue({})
    })

    afterEach(async () => {
        await dbUtils(app).fopClosureApplication.cleanupBy('applicationId', cleanupIds)
        await Promise.all(cleanupDataIds.map(async (dataId) => await fopClosureApplicationDataRepository.remove(dataId)))
    })

    const seedDraft = async (
        userIdentifier: string,
        data: ApplicationData,
        overrides: Partial<FopClosureApplication> = {},
    ): Promise<FopClosureApplication> => {
        const dataId = await fopClosureApplicationDataRepository.create(data)

        cleanupDataIds.push(dataId)

        const seeded = await dbUtils(app).fopClosureApplication.seed.save({
            userIdentifier,
            status: FopClosureApplicationStatuses.Draft,
            dataId,
            ...overrides,
        })

        cleanupIds.push(seeded.applicationId)

        return seeded
    }

    const saveApplicationContacts = async (
        session: UserSession,
        applicationId: string,
        contacts: { phoneNumber: string; email: string } = { phoneNumber, email },
    ): Promise<ActionResult> =>
        await privateEntrepreneurServiceClient.saveFopClosureApplicationContacts(
            { applicationId, ...contacts },
            clientCallOptions({ session }),
        )

    describe('saving', () => {
        it('should save the contacts, form the PDF, move the draft to signatureAwaiting and return the confirmation step', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const { hashedFiles, ...data } = getApplicationData(session)

            const draft = await seedDraft(session.user.identifier, { ...data, hashedFiles })

            // Act
            const result = await saveApplicationContacts(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ nextStep: NextSteps.ApplicationClosureData })
            expect(await fopClosureApplicationDataRepository.getSafe(draft.dataId!)).toEqual<ApplicationData>({
                ...data,
                phoneNumber: storedPhoneNumber,
                email,
            })
            const updated = await findApplication(draft.applicationId)

            expect(supergenClient.createPdf).toHaveBeenCalledOnce()
            expect(updated).toMatchObject({ status: FopClosureApplicationStatuses.SignatureAwaiting, applicationFileId: newFileId })
            expect(updated?.statusHistory.map(({ status }) => status)).toEqual([
                FopClosureApplicationStatuses.Draft,
                FopClosureApplicationStatuses.SignatureAwaiting,
            ])
            expect(fileClient.deleteStorageFile).not.toHaveBeenCalled()
        })

        it('should replace the PDF and keep the status when the user comes back to the contacts', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const application = await seedDraft(session.user.identifier, getApplicationData(session), {
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                applicationFileId: previousFileId,
            })

            // Act
            await saveApplicationContacts(session, application.applicationId)

            // Assert
            const updated = await findApplication(application.applicationId)

            expect(updated).toMatchObject({ status: FopClosureApplicationStatuses.SignatureAwaiting, applicationFileId: newFileId })
            expect(updated?.statusHistory.map(({ status }) => status)).toEqual([FopClosureApplicationStatuses.SignatureAwaiting])
            expect((await fopClosureApplicationDataRepository.getSafe(application.dataId!))?.hashedFiles).toBeUndefined()
            expect(fileClient.deleteStorageFile).toHaveBeenCalledExactlyOnceWith({ id: previousFileId })
        })

        it('should upload every application PDF under its own name with the backup TTL', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const application = await seedDraft(session.user.identifier, getApplicationData(session), {
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                applicationFileId: previousFileId,
            })

            // Act
            await saveApplicationContacts(session, application.applicationId)
            await saveApplicationContacts(session, application.applicationId)

            // Assert
            const { applicationFileName, fileTtlS } = config.fopClosure.application
            const fileNameSuffix = `-${applicationFileName}-${application.applicationId}.pdf`
            const uploads = vi.mocked(fileClient.uploadPrivateFile).mock.calls.map(([request]) => request)

            expect(uploads).toEqual([
                expect.objectContaining({ fileName: expect.stringContaining(fileNameSuffix), expiresInSeconds: fileTtlS }),
                expect.objectContaining({ fileName: expect.stringContaining(fileNameSuffix), expiresInSeconds: fileTtlS }),
            ])
            expect(uploads[0]?.fileName).not.toBe(uploads[1]?.fileName)
        })

        it('should keep the data, the status and the previous PDF when the PDF cannot be formed', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const data = getApplicationData(session)

            const application = await seedDraft(session.user.identifier, data, {
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                applicationFileId: previousFileId,
            })

            vi.spyOn(supergenClient, 'createPdf').mockRejectedValueOnce(new Error(supergenErrorMessage))

            // Act & Assert
            await expect(saveApplicationContacts(session, application.applicationId)).rejects.toMatchObject({
                message: expect.stringContaining(supergenErrorMessage),
            })
            expect(await fopClosureApplicationDataRepository.getSafe(application.dataId!)).toEqual<ApplicationData>(data)
            expect(await findApplication(application.applicationId)).toMatchObject({
                status: FopClosureApplicationStatuses.SignatureAwaiting,
                applicationFileId: previousFileId,
            })
            expect(fileClient.uploadPrivateFile).not.toHaveBeenCalled()
            expect(fileClient.deleteStorageFile).not.toHaveBeenCalled()
        })

        it('should show the saved contacts on the contacts screen', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session))

            // Act
            await saveApplicationContacts(session, draft.applicationId)
            const result = await privateEntrepreneurServiceClient.getFopClosureApplicationContacts(
                { applicationId: draft.applicationId },
                clientCallOptions({ session }),
            )

            // Assert
            expect(result.body).toContainEqual(getExpectedContactsInputBlockOrg(phoneNumber.slice(3), email))
        })
    })

    describe('lock', () => {
        it('should save the contacts under the application lock shared with the hashes and the signature', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session))

            vi.spyOn(redlock, 'lock')

            // Act
            await saveApplicationContacts(session, draft.applicationId)

            // Assert
            expect(redlock.lock).toHaveBeenCalledExactlyOnceWith(`fop_closure_application_${draft.applicationId}`, applicationLockTtlMs)
        })
    })

    describe('validation', () => {
        it.each([
            { value: '' },
            { value: '0950050505' },
            { value: storedPhoneNumber },
            { value: '380000000000' },
            { value: '48123456789' },
        ])('should reject the phone $value before reaching the handler', async ({ value }) => {
            // Arrange
            const session = testKit.session.getUserSession()
            const data = getApplicationData(session)

            const draft = await seedDraft(session.user.identifier, data)

            // Act & Assert
            await expect(saveApplicationContacts(session, draft.applicationId, { phoneNumber: value, email })).rejects.toMatchObject({
                message: expect.stringContaining('validation'),
            })
            expect(await fopClosureApplicationDataRepository.getSafe(draft.dataId!)).toEqual<ApplicationData>(data)
        })

        it.each([{ value: '' }, { value: 'not-an-email' }])(
            'should reject the email $value before reaching the handler',
            async ({ value }) => {
                // Arrange
                const session = testKit.session.getUserSession()

                const draft = await seedDraft(session.user.identifier, getApplicationData(session))

                // Act & Assert
                await expect(saveApplicationContacts(session, draft.applicationId, { phoneNumber, email: value })).rejects.toMatchObject({
                    message: expect.stringContaining('validation'),
                })
            },
        )
    })

    describe('access', () => {
        it('should not save the contacts of a draft that belongs to another user', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const otherSession = testKit.session.getUserSession()
            const data = getApplicationData(otherSession)

            const draft = await seedDraft(otherSession.user.identifier, data)

            // Act & Assert
            await expect(saveApplicationContacts(session, draft.applicationId)).rejects.toMatchObject({
                message: expect.stringContaining(applicationNotFoundMessage),
            })
            expect(await fopClosureApplicationDataRepository.getSafe(draft.dataId!)).toEqual<ApplicationData>(data)
            expect(supergenClient.createPdf).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode once the application is no longer a draft`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const application = await seedDraft(session.user.identifier, getApplicationData(session), {
                status: FopClosureApplicationStatuses.Sending,
            })

            // Act
            const result = await saveApplicationContacts(session, application.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.ApplicationStatusChanged })
            expect(supergenClient.createPdf).not.toHaveBeenCalled()
        })

        it(`should return ${ProcessCodes.ApplicationStatusChanged} processCode and delete the new PDF on a status change`, async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session))

            vi.spyOn(fopClosureApplicationRepository, 'markAsSignatureAwaiting').mockResolvedValueOnce(null)

            // Act
            const result = await saveApplicationContacts(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>({ processCode: ProcessCodes.ApplicationStatusChanged })
            expect(fileClient.deleteStorageFile).toHaveBeenCalledExactlyOnceWith({ id: newFileId })
            expect((await findApplication(draft.applicationId))?.status).toBe(FopClosureApplicationStatuses.Draft)
        })
    })
})

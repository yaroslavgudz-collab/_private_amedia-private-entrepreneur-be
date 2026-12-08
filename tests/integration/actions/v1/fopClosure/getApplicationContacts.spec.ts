import { clientCallOptions } from '@diia-inhouse/diia-app'

import { Types } from '@diia-inhouse/db'
import TestKit from '@diia-inhouse/test'
import { UserSession } from '@diia-inhouse/types'

import GetApplicationContactsAction from '#actions/v1/fopClosure/getApplicationContacts.js'
import { ActionResult } from '#actions/v1/fopClosure/getApplicationContacts.types.js'

import { ProcessCodes } from '#services/fopClosure/fopClosure.types.js'

import { FopClosureApplication, FopClosureApplicationStatuses } from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { dbUtils } from '#tests/utils/dbUtils.js'
import { getExpectedContactsScreen } from '#tests/utils/designSystem/fopClosure.js'
import { getExpectedProcessCodeView } from '#tests/utils/designSystem/shared.js'
import { getApp } from '#tests/utils/getApp.js'

import { PrivateEntrepreneurServicePublicClient } from '#generated/index.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'

const applicationNotFoundMessage = 'Application not found'
const dataNotFoundMessage = 'Application data not found'
const phoneNumber = '+380950050505'
const localPhoneNumber = '950050505'
const email = 'applicant@example.com'

function getApplicationData(session: UserSession, overrides: Partial<ApplicationData> = {}): ApplicationData {
    const { lName, fName, mName, itn } = session.user

    return { lastName: lName, firstName: fName, middleName: mName, rnokpp: itn, phoneNumber, email, ...overrides }
}

describe(`Action ${GetApplicationContactsAction.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let privateEntrepreneurServiceClient: PrivateEntrepreneurServicePublicClient
    let fopClosureApplicationDataRepository: FopClosureApplicationDataRepository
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
    })

    beforeEach(() => {
        cleanupIds = []
        cleanupDataIds = []
    })

    afterEach(async () => {
        await dbUtils(app).fopClosureApplication.cleanupBy('applicationId', cleanupIds)
        await Promise.all(cleanupDataIds.map(async (dataId) => await fopClosureApplicationDataRepository.remove(dataId)))
    })

    const seed = async (userIdentifier: string, overrides: Partial<FopClosureApplication> = {}): Promise<FopClosureApplication> => {
        const seeded = await dbUtils(app).fopClosureApplication.seed.save({
            userIdentifier,
            status: FopClosureApplicationStatuses.Draft,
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

    const getApplicationContacts = async (session: UserSession, applicationId: string): Promise<ActionResult> =>
        await privateEntrepreneurServiceClient.getFopClosureApplicationContacts({ applicationId }, clientCallOptions({ session }))

    describe('contacts', () => {
        it.each([FopClosureApplicationStatuses.Draft, FopClosureApplicationStatuses.SignatureAwaiting])(
            'should render the contacts screen of the %s application with the phone and email from the application data',
            async (status) => {
                // Arrange
                const session = testKit.session.getUserSession()

                const draft = await seedDraft(session.user.identifier, getApplicationData(session), { status })

                // Act
                const result = await getApplicationContacts(session, draft.applicationId)

                // Assert
                expect(result).toEqual<ActionResult>(getExpectedContactsScreen(draft.applicationId, localPhoneNumber, email))
            },
        )

        it('should leave the inputs empty when the application has no contacts', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seedDraft(session.user.identifier, getApplicationData(session, { phoneNumber: '', email: '' }))

            // Act
            const result = await getApplicationContacts(session, draft.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedContactsScreen(draft.applicationId))
        })
    })

    describe('access', () => {
        it('should not return a draft that belongs to another user', async () => {
            // Arrange
            const session = testKit.session.getUserSession()
            const otherSession = testKit.session.getUserSession()

            const draft = await seedDraft(otherSession.user.identifier, getApplicationData(otherSession))

            // Act & Assert
            await expect(getApplicationContacts(session, draft.applicationId)).rejects.toMatchObject({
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
            const result = await getApplicationContacts(session, application.applicationId)

            // Assert
            expect(result).toEqual<ActionResult>(getExpectedProcessCodeView(ProcessCodes.ApplicationStatusChanged))
        })

        it('should reject a draft without the application data', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            const draft = await seed(session.user.identifier)

            // Act & Assert
            await expect(getApplicationContacts(session, draft.applicationId)).rejects.toMatchObject({
                message: expect.stringContaining(dataNotFoundMessage),
            })
        })

        it('should reject an empty applicationId before reaching the handler', async () => {
            // Arrange
            const session = testKit.session.getUserSession()

            // Act & Assert
            await expect(getApplicationContacts(session, '')).rejects.toMatchObject({
                message: expect.stringContaining('validation'),
            })
        })
    })
})

import { clientCallOptions } from '@diia-inhouse/diia-app'

import TestKit from '@diia-inhouse/test'
import { UserSession } from '@diia-inhouse/types'

import GetFinalScreenAction from '#actions/v1/fopClosure/getFinalScreen.js'
import { ActionResult } from '#actions/v1/fopClosure/getFinalScreen.types.js'

import { FinalScreenCodes } from '#services/fopClosure/fopClosure.types.js'

import { FopClosureApplication, FopClosureApplicationStatus, FopClosureApplicationStatuses } from '#models/fopClosureApplication.types.js'

import { dbUtils } from '#tests/utils/dbUtils.js'
import {
    getExpectedCancellationBlock,
    getExpectedCancellationBottomGroup,
    getExpectedFinalScreenBlock,
    getExpectedFinalScreenBottomGroup,
    getExpectedFinalTopGroup,
} from '#tests/utils/designSystem/fopClosure.js'
import { getApp } from '#tests/utils/getApp.js'

import { PrivateEntrepreneurServicePublicClient } from '#generated/index.js'

const applicationNotFoundMessage = 'Application not found'
const unknownApplicationId = '00000000-0000-0000-0000-000000000000'

function getExpectedScreen(): ActionResult {
    return {
        topGroup: getExpectedFinalTopGroup(),
        body: [],
        centeredBody: [getExpectedFinalScreenBlock()],
        bottomGroup: getExpectedFinalScreenBottomGroup(),
    }
}

function getExpectedCancelledScreen(): ActionResult {
    return {
        topGroup: getExpectedFinalTopGroup(),
        body: [],
        centeredBody: [getExpectedCancellationBlock()],
        bottomGroup: getExpectedCancellationBottomGroup(),
    }
}

describe(`Action ${GetFinalScreenAction.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let privateEntrepreneurServiceClient: PrivateEntrepreneurServicePublicClient
    let testKit: TestKit
    let cleanupIds: string[] = []

    beforeAll(async () => {
        app = await getApp()
        testKit = app.container.resolve('testKit')
        privateEntrepreneurServiceClient = app.container.resolve('privateEntrepreneurServiceClient')
    })

    beforeEach(() => {
        cleanupIds = []
    })

    afterEach(async () => {
        await dbUtils(app).fopClosureApplication.cleanupBy('applicationId', cleanupIds)
    })

    const seed = async (session: UserSession, status: FopClosureApplicationStatus): Promise<FopClosureApplication> => {
        const seeded = await dbUtils(app).fopClosureApplication.seed.save({ userIdentifier: session.user.identifier, status })

        cleanupIds.push(seeded.applicationId)

        return seeded
    }

    const getFinalScreen = async (session: UserSession, applicationId: string, code: string): Promise<ActionResult> =>
        await privateEntrepreneurServiceClient.getFopClosureFinalScreen({ applicationId, code }, clientCallOptions({ session }))

    it(`should return the application sending screen for ${FinalScreenCodes.FopClosureSuccess}`, async () => {
        // Arrange
        const session = testKit.session.getUserSession()

        const application = await seed(session, FopClosureApplicationStatuses.Sending)

        // Act
        const result = await getFinalScreen(session, application.applicationId, FinalScreenCodes.FopClosureSuccess)

        // Assert
        expect(result).toEqual<ActionResult>(getExpectedScreen())
    })

    it(`should return the application cancelled screen for ${FinalScreenCodes.FopClosureCancelled}`, async () => {
        // Arrange
        const session = testKit.session.getUserSession()

        const application = await seed(session, FopClosureApplicationStatuses.Cancelled)

        // Act
        const result = await getFinalScreen(session, application.applicationId, FinalScreenCodes.FopClosureCancelled)

        // Assert
        expect(result).toEqual<ActionResult>(getExpectedCancelledScreen())
    })

    it('should reject the application of another user', async () => {
        // Arrange
        const session = testKit.session.getUserSession()
        const otherSession = testKit.session.getUserSession()

        const application = await seed(otherSession, FopClosureApplicationStatuses.Sending)

        // Act & Assert
        await expect(getFinalScreen(session, application.applicationId, FinalScreenCodes.FopClosureSuccess)).rejects.toMatchObject({
            message: expect.stringContaining(applicationNotFoundMessage),
        })
    })

    it('should reject an unknown applicationId', async () => {
        // Arrange
        const session = testKit.session.getUserSession()

        // Act & Assert
        await expect(getFinalScreen(session, unknownApplicationId, FinalScreenCodes.FopClosureSuccess)).rejects.toMatchObject({
            message: expect.stringContaining(applicationNotFoundMessage),
        })
    })

    it('should reject an unknown code before reaching the handler', async () => {
        // Arrange
        const session = testKit.session.getUserSession()

        const application = await seed(session, FopClosureApplicationStatuses.Sending)

        // Act & Assert
        await expect(getFinalScreen(session, application.applicationId, 'FOP_closure_success')).rejects.toMatchObject({
            message: expect.stringContaining('validation'),
        })
    })

    it('should reject an empty applicationId before reaching the handler', async () => {
        // Arrange
        const session = testKit.session.getUserSession()

        // Act & Assert
        await expect(getFinalScreen(session, '', FinalScreenCodes.FopClosureSuccess)).rejects.toMatchObject({
            message: expect.stringContaining('validation'),
        })
    })
})

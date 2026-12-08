import { clientCallOptions } from '@diia-inhouse/diia-app'

import TestKit from '@diia-inhouse/test'

import GetFinalScreenAction from '#actions/v1/fopClosure/getFinalScreen.js'
import { ActionResult } from '#actions/v1/fopClosure/getFinalScreen.types.js'

import { FinalScreenCodes } from '#services/fopClosure/fopClosure.types.js'

import {
    getExpectedFinalScreenBlock,
    getExpectedFinalScreenBottomGroup,
    getExpectedFinalTopGroup,
} from '#tests/utils/designSystem/fopClosure.js'
import { getApp } from '#tests/utils/getApp.js'

import { PrivateEntrepreneurServicePublicClient } from '#generated/index.js'

const anyApplicationId = '11111111-1111-1111-1111-111111111111'

function getExpectedScreen(): ActionResult {
    return {
        topGroup: getExpectedFinalTopGroup(),
        body: [],
        centeredBody: [getExpectedFinalScreenBlock()],
        bottomGroup: getExpectedFinalScreenBottomGroup(),
    }
}

describe(`Action ${GetFinalScreenAction.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let privateEntrepreneurServiceClient: PrivateEntrepreneurServicePublicClient
    let testKit: TestKit

    beforeAll(async () => {
        app = await getApp()
        testKit = app.container.resolve('testKit')
        privateEntrepreneurServiceClient = app.container.resolve('privateEntrepreneurServiceClient')
    })

    it('should return the static screen', async () => {
        // Arrange
        const session = testKit.session.getUserSession()

        // Act
        const result = await privateEntrepreneurServiceClient.getFopClosureFinalScreen(
            { applicationId: anyApplicationId, code: FinalScreenCodes.FopClosureSuccess },
            clientCallOptions({ session }),
        )

        // Assert
        expect(result).toEqual<ActionResult>(getExpectedScreen())
    })

    it('should not read the application, so an unknown applicationId still renders', async () => {
        // Arrange
        const session = testKit.session.getUserSession()

        // Act
        const result = await privateEntrepreneurServiceClient.getFopClosureFinalScreen(
            { applicationId: '00000000-0000-0000-0000-000000000000', code: FinalScreenCodes.FopClosureSuccess },
            clientCallOptions({ session }),
        )

        // Assert
        expect(result).toEqual<ActionResult>(getExpectedScreen())
    })

    it('should reject an empty applicationId before reaching the handler', async () => {
        // Arrange
        const session = testKit.session.getUserSession()

        // Act & Assert
        await expect(
            privateEntrepreneurServiceClient.getFopClosureFinalScreen(
                { applicationId: '', code: FinalScreenCodes.FopClosureSuccess },
                clientCallOptions({ session }),
            ),
        ).rejects.toMatchObject({ message: expect.stringContaining('validation') })
    })
})

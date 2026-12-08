import GetAddResultAction from '#actions/v1/getAddResult.js'
import { ActionResult } from '#actions/v1/getAddResult.types.js'

import { getApp } from '#tests/utils/getApp.js'

import { PrivateEntrepreneurServiceClient } from '#generated/index.js'

describe(`Action ${GetAddResultAction.name}`, () => {
    let app: Awaited<ReturnType<typeof getApp>>
    let privateEntrepreneurServiceClient: PrivateEntrepreneurServiceClient

    beforeAll(async () => {
        app = await getApp()
        privateEntrepreneurServiceClient = app.container.resolve('privateEntrepreneurServiceClient')
    })

    it('should return correct result', async () => {
        // Arrange
        const a = 2
        const b = 3

        // Act
        const result = await privateEntrepreneurServiceClient.getAddResult({ a, b })

        // Assert
        expect(result).toEqual<ActionResult>({ result: 5 })
    })
})

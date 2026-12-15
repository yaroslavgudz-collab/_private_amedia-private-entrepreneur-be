import { ServiceOperator } from '@diia-inhouse/diia-app'

import { TestDeps } from '#tests/interfaces.js'
import { getApp } from '#tests/utils/getApp.js'

import { AppConfig } from '#configs/config.types.js'
import { AppDeps } from '#deps/types.js'

describe('bootstrap', () => {
    let app: ServiceOperator<AppConfig, AppDeps & TestDeps>

    beforeAll(async () => {
        app = await getApp()
    })

    it('should resolve every registered dependency', () => {
        // Arrange
        const dependencies: (keyof (AppDeps & TestDeps))[] = [
            'authServicePrivateClient',
            'diiaSignaturePrivateClient',
            'documentsServiceClient',
            'fileClient',
            'supergenClient',
            'userServiceClient',
            'edrProvider',
            'i18next',
            'localesCommon',
            'localesFopClosure',
            'temporalClient',
            'auth',
            'encryptedStorage',
        ]

        // Act & Assert
        for (const dependency of dependencies) {
            expect(app.container.resolve(dependency)).toBeDefined()
        }
    })

    it('should resolve the PDF locales registered outside the typed dependencies', () => {
        // Act & Assert
        expect(app.container.resolve('localesApplicationPdf')).toBeDefined()
    })

    it('should expose the public grpc service', () => {
        // Act & Assert
        expect(app.container.resolve('privateEntrepreneurServiceClient')).toBeDefined()
    })
})

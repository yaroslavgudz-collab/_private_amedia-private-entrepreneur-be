import { AuthServiceClient } from '@diia-inhouse/auth-service-client'
import { AuthService } from '@diia-inhouse/crypto'
import { EncryptedStorageService } from '@diia-inhouse/db'
import { DiiaSignaturePrivateClient } from '@diia-inhouse/diia-signature-service-client'
import { DocumentsServiceClient } from '@diia-inhouse/documents-service-client'
import { FileClient } from '@diia-inhouse/file-service-client'
import { I18nextService } from '@diia-inhouse/i18n'
import { SupergenClient } from '@diia-inhouse/super-gen-client'
import { UserServiceClient } from '@diia-inhouse/user-service-client'
import { TemporalClient } from '@diia-inhouse/workflow/client'

import EdrProvider from '#providers/edr/index.js'

import { AppConfig } from '#configs/config.types.js'
import { LocalesCommon, LocalesFopClosure } from '#views/types.js'

export interface GrpcClientsDeps {
    authServicePrivateClient: AuthServiceClient
    diiaSignaturePrivateClient: DiiaSignaturePrivateClient
    documentsServiceClient: DocumentsServiceClient
    fileClient: FileClient
    supergenClient: SupergenClient
    userServiceClient: UserServiceClient
}

export interface ProvidersDeps {
    edrProvider: EdrProvider
}

export interface LocalesDeps {
    i18next: I18nextService
    localesCommon: LocalesCommon
    localesFopClosure: LocalesFopClosure
}

export interface ServicesDeps {
    temporalClient: TemporalClient
    auth: AuthService
    encryptedStorage: EncryptedStorageService
}

export type AppDeps = { config: AppConfig } & GrpcClientsDeps & ProvidersDeps & LocalesDeps & ServicesDeps

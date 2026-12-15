import { DepsFactoryFn, GrpcClientFactory, NameAndRegistrationPair, asClass, asFunction } from '@diia-inhouse/diia-app'

import { AuthServiceDefinition } from '@diia-inhouse/auth-service-client'
import { AuthService } from '@diia-inhouse/crypto'
import { EncryptedStorageService } from '@diia-inhouse/db'
import { DiiaSignaturePrivateDefinition } from '@diia-inhouse/diia-signature-service-client'
import { DocumentsServiceDefinition } from '@diia-inhouse/documents-service-client'
import { FileDefinition } from '@diia-inhouse/file-service-client'
import { I18nextService } from '@diia-inhouse/i18n'
import { SupergenDefinition } from '@diia-inhouse/super-gen-client'
import { UserServiceDefinition } from '@diia-inhouse/user-service-client'
import { TemporalClient } from '@diia-inhouse/workflow/client'

import EdrProvider from '#providers/edr/index.js'

import encryptedStorageModel from '#models/encryptedStorage.js'

import { AppConfig } from '#configs/config.types.js'
import { AppDeps, GrpcClientsDeps, LocalesDeps, ProvidersDeps, ServicesDeps } from '#deps/types.js'

export default async (config: AppConfig): ReturnType<DepsFactoryFn<AppConfig, AppDeps>> => {
    const {
        grpc: {
            authServiceAddress,
            diiaSignatureServiceAddress,
            documentsServiceAddress,
            fileServiceAddress,
            supergenServiceAddress,
            userServiceAddress,
        },
        temporal,
        auth: authConfig,
    } = config

    const grpcClientsDeps: NameAndRegistrationPair<GrpcClientsDeps> = {
        authServicePrivateClient: asFunction((grpcClientFactory: GrpcClientFactory) =>
            grpcClientFactory.createGrpcClient(AuthServiceDefinition, authServiceAddress),
        ).singleton(),
        diiaSignaturePrivateClient: asFunction((grpcClientFactory: GrpcClientFactory) =>
            grpcClientFactory.createGrpcClient(DiiaSignaturePrivateDefinition, diiaSignatureServiceAddress),
        ).singleton(),
        documentsServiceClient: asFunction((grpcClientFactory: GrpcClientFactory) =>
            grpcClientFactory.createGrpcClient(DocumentsServiceDefinition, documentsServiceAddress),
        ).singleton(),
        fileClient: asFunction((grpcClientFactory: GrpcClientFactory) =>
            grpcClientFactory.createGrpcClient(FileDefinition, fileServiceAddress),
        ).singleton(),
        supergenClient: asFunction((grpcClientFactory: GrpcClientFactory) =>
            grpcClientFactory.createGrpcClient(SupergenDefinition, supergenServiceAddress),
        ).singleton(),
        userServiceClient: asFunction((grpcClientFactory: GrpcClientFactory) =>
            grpcClientFactory.createGrpcClient(UserServiceDefinition, userServiceAddress),
        ).singleton(),
    }

    const providersDeps: NameAndRegistrationPair<ProvidersDeps> = {
        edrProvider: asClass(EdrProvider).singleton(),
    }

    const localesDeps: NameAndRegistrationPair<LocalesDeps> = {
        i18next: asClass(I18nextService).singleton(),
        localesCommon: asFunction((i18next: I18nextService) => i18next.ns('common')).singleton(),
        localesFopClosure: asFunction((i18next: I18nextService) => i18next.ns('fopClosure')).singleton(),
    }

    const pdfLocalesDeps = {
        localesApplicationPdf: asFunction((i18next: I18nextService) =>
            i18next.getInstance().getFixedT('uk', 'pdf/fopClosureApplicationPdf'),
        ).singleton(),
    }

    const servicesDeps: NameAndRegistrationPair<ServicesDeps> = {
        temporalClient: asClass(TemporalClient, { injector: () => ({ config: temporal }) }).singleton(),
        auth: asClass(AuthService, { injector: () => ({ authConfig }) }).singleton(),
        encryptedStorage: asClass(EncryptedStorageService, { injector: () => ({ encryptedStorageModel }) }).singleton(),
    }

    return {
        ...grpcClientsDeps,
        ...providersDeps,
        ...localesDeps,
        ...pdfLocalesDeps,
        ...servicesDeps,
    }
}

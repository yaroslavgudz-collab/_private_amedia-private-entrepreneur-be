import { Application, GrpcClientFactory, ServiceContext, ServiceOperator, NodeTracerProvider, asFunction } from '@diia-inhouse/diia-app'

import { TestDeps } from '#tests/interfaces.js'
import deps from '#tests/utils/getDeps.js'

import config from '#configs/config.js'
import { AppConfig } from '#configs/config.types.js'
import { loggerConfig } from '#configs/logger.js'
import { AppDeps } from '#deps/types.js'
import { PrivateEntrepreneurServicePublicDefinition } from '#generated/index.js'

const modules = {
    actions: import.meta.glob('/src/actions/**/*.ts'),
    providers: import.meta.glob('/src/providers/**/*.ts'),
    repositories: import.meta.glob('/src/repositories/**/*.ts'),
    services: import.meta.glob('/src/services/**/*.ts'),
    views: import.meta.glob('/src/views/**/*.ts'),
}

export async function getApp(): Promise<ServiceOperator<AppConfig, AppDeps & TestDeps>> {
    const app = new Application<ServiceContext<AppConfig, AppDeps & TestDeps>>(
        'PrivateEntrepreneur',
        new NodeTracerProvider(),
        loggerConfig,
    )

    await app.setConfig(config)
    await app.setDeps(deps)

    const dynamicDeps = await app.extractDependenciesFromModules(modules, 'src')
    const appOperator = await app.initialize(dynamicDeps)
    const { grpcService } = await appOperator.start()

    appOperator.container.register({
        privateEntrepreneurServiceClient: asFunction((grpcClientFactory: GrpcClientFactory) =>
            grpcClientFactory.createGrpcClient(PrivateEntrepreneurServicePublicDefinition, `localhost:${grpcService.serverPort}`),
        ).singleton(),
    })

    return appOperator
}

import { Application, GrpcClientFactory, ServiceContext, ServiceOperator, NodeTracerProvider, asFunction } from '@diia-inhouse/diia-app'

import { TestDeps } from '#tests/interfaces.js'
import deps from '#tests/utils/getDeps.js'

import config from '#configs/config.js'
import { AppConfig } from '#configs/config.types.js'
import { loggerConfig } from '#configs/logger.js'
import { AppDeps } from '#deps/types.js'
import { PrivateEntrepreneurServiceDefinition } from '#generated/index.js'

const modules = {
    actions: import.meta.glob('/src/actions/**/*.ts'),
    services: import.meta.glob('/src/services/**/*.ts'),
}

export async function getApp(): Promise<ServiceOperator<AppConfig, AppDeps & TestDeps>> {
    const app = new Application<ServiceContext<AppConfig, AppDeps & TestDeps>>(
        'PrivateEntrepreneurService',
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
            grpcClientFactory.createGrpcClient(PrivateEntrepreneurServiceDefinition, `localhost:${grpcService.serverPort}`),
        ).singleton(),
    })

    return appOperator
}

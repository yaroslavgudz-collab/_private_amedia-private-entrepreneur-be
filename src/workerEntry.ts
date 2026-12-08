import { nodeTracerProvider } from '@diia-inhouse/diia-app/tracing/register'

import { Application, ServiceContext } from '@diia-inhouse/diia-app'

import { utils } from '@diia-inhouse/utils'
import { runStandaloneWorker } from '@diia-inhouse/workflow/worker'

import configFactory from '#configs/config.js'
import { AppConfig } from '#configs/config.types.js'
import { loggerConfig } from '#configs/logger.js'
import deps from '#deps/index.js'
import { AppDeps } from '#deps/types.js'
import { workerActivities } from '#worker/activities/index.js'

const serviceName = utils.getServiceName()

async function start(): Promise<void> {
    const app = new Application<ServiceContext<AppConfig, AppDeps>>(serviceName, nodeTracerProvider, loggerConfig)

    await runStandaloneWorker(app, {
        configFactory,
        deps,
        workflowsPath: import.meta.resolve('./worker/workflows/index.js'),
        activities: workerActivities,
        nodeTracerProvider,
    })
}

void start()

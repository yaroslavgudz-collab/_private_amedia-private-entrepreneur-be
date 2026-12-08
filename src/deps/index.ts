import { DepsFactoryFn, asClass } from '@diia-inhouse/diia-app'

import { TemporalClient } from '@diia-inhouse/workflow/client'

import { AppConfig } from '#configs/config.types.js'
import { AppDeps } from '#deps/types.js'

export default async (config: AppConfig): ReturnType<DepsFactoryFn<AppConfig, AppDeps>> => {
    const { temporal } = config

    return {
        temporalClient: asClass(TemporalClient, { injector: () => ({ config: temporal }) }).singleton(),
    }
}

import { TemporalClient } from '@diia-inhouse/workflow/client'

import { AppConfig } from '#configs/config.types.js'

export type AppDeps = {
    config: AppConfig
    temporalClient: TemporalClient
}

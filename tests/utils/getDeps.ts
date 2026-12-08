import { mockDeep } from 'vitest-mock-extended'

import { DepsFactoryFn, asClass, asValue } from '@diia-inhouse/diia-app'

import TestKit from '@diia-inhouse/test'
import { TemporalClient } from '@diia-inhouse/workflow/client'

import { TestDeps } from '#tests/interfaces.js'

import { AppConfig } from '#configs/config.types.js'
import deps from '#deps/index.js'
import { AppDeps } from '#deps/types.js'

export default async (config: AppConfig): ReturnType<DepsFactoryFn<AppConfig, AppDeps & TestDeps>> => {
    return {
        ...(await deps(config)),

        testKit: asClass(TestKit).singleton(),
        temporalClient: asValue(mockDeep<TemporalClient>({ onInit: vi.fn() })),
    }
}

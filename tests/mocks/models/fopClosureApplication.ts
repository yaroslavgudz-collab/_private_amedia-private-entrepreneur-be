import { RandomUtils } from '@diia-inhouse/utils'

import { FopClosureApplication, FopClosureApplicationStatuses } from '#models/fopClosureApplication.types.js'

export function getFopClosureApplication(overrides: Partial<FopClosureApplication> = {}): FopClosureApplication {
    const status = overrides.status ?? FopClosureApplicationStatuses.Draft
    const statusDate = overrides.statusDate ?? new Date()
    const createdAt = overrides.createdAt ?? statusDate

    return {
        applicationId: RandomUtils.generateUUID(),
        userIdentifier: RandomUtils.generateUUID(),
        statusHistory: [{ status, date: statusDate }],
        updatedAt: createdAt,
        ...overrides,
        status,
        statusDate,
        createdAt,
    }
}

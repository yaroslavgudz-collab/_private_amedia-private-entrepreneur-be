import { sanitizeFilter } from '@diia-inhouse/db'
import { buildDbUtilsFn } from '@diia-inhouse/test'

import fopClosureApplicationModel from '#models/fopClosureApplication.js'
import { FopClosureApplication } from '#models/fopClosureApplication.types.js'

import { getFopClosureApplication } from '#tests/mocks/models/fopClosureApplication.js'
import type { getApp } from '#tests/utils/getApp.js'

const buildFn = buildDbUtilsFn(
    { fopClosureApplication: getFopClosureApplication },
    { fopClosureApplication: { mongo: fopClosureApplicationModel } },
)

export const dbUtils = (app: Awaited<ReturnType<typeof getApp>>): ReturnType<typeof buildFn> => {
    const databaseAdapter = app.container.resolve('databaseAdapter')!

    return buildFn({ databaseAdapter })
}

export async function findApplication(applicationId: string): Promise<FopClosureApplication | null> {
    return await fopClosureApplicationModel.findOne(sanitizeFilter({ applicationId })).lean<FopClosureApplication>()
}

export async function findApplicationsByUser(userIdentifier: string): Promise<FopClosureApplication[]> {
    return await fopClosureApplicationModel.find(sanitizeFilter({ userIdentifier })).sort({ createdAt: 1 }).lean<FopClosureApplication[]>()
}

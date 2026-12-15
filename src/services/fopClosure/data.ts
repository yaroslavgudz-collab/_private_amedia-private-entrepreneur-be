import { Types } from '@diia-inhouse/db'
import { ErrorType, NotFoundError } from '@diia-inhouse/errors'
import { RedlockService } from '@diia-inhouse/redis'
import { DurationMs, Logger } from '@diia-inhouse/types'

import { FopClosureApplication, FopClosureApplicationDraftStatus } from '#models/fopClosureApplication.types.js'

import FopClosureApplicationRepository from '#repositories/fopClosureApplication.js'
import FopClosureApplicationDataRepository from '#repositories/fopClosureApplicationData.js'

import {
    FopClosureApplicationDataWithId,
    FopClosureDraftWithDataResult,
    FopClosureGetDraftWithDataParams,
    FopClosureSaveCodeParams,
} from './data.types.js'

export default class FopClosureDataService {
    private readonly applicationLockKeyPrefix = 'fop_closure_application'

    private readonly applicationLockTtlMs = DurationMs.Second * 30

    constructor(
        private readonly logger: Logger,
        private readonly redlock: RedlockService,
        private readonly fopClosureApplicationRepository: FopClosureApplicationRepository,
        private readonly fopClosureApplicationDataRepository: FopClosureApplicationDataRepository,
    ) {}

    async withApplicationLock<T>(applicationId: string, run: () => Promise<T>): Promise<T> {
        const lock = await this.redlock.lock(`${this.applicationLockKeyPrefix}_${applicationId}`, this.applicationLockTtlMs)

        try {
            return await run()
        } finally {
            await lock.release()
        }
    }

    async getOwnApplication(userIdentifier: string, applicationId: string): Promise<FopClosureApplication> {
        const application = await this.fopClosureApplicationRepository.findOwnByApplicationId(userIdentifier, applicationId)

        if (!application) {
            throw new NotFoundError('Application not found', undefined, ErrorType.Operated)
        }

        return application
    }

    async getDraftWithData(params: FopClosureGetDraftWithDataParams): Promise<FopClosureDraftWithDataResult> {
        const { userIdentifier, applicationId, expectedStatuses } = params

        const application = await this.getOwnApplication(userIdentifier, applicationId)

        if (!this.hasExpectedStatus(application, expectedStatuses)) {
            return { isStatusChanged: true }
        }

        const { dataId, data } = await this.getData(application)

        return { isStatusChanged: false, application, dataId, data }
    }

    async getData(application: FopClosureApplication): Promise<FopClosureApplicationDataWithId> {
        const { dataId } = application

        const data = dataId ? await this.fopClosureApplicationDataRepository.getSafe(dataId) : undefined
        if (!dataId || !data) {
            throw new NotFoundError('Application data not found', undefined, ErrorType.Operated)
        }

        return { dataId, data }
    }

    async prolongDataSafe({ applicationId, dataId }: FopClosureApplication): Promise<void> {
        if (!dataId) {
            return
        }

        try {
            await this.fopClosureApplicationDataRepository.setResultExpiration(dataId)
        } catch (err) {
            this.logger.error('Failed to prolong the application data', { err, applicationId })
        }
    }

    async saveCodeSafe(params: FopClosureSaveCodeParams): Promise<void> {
        const { applicationId, dataId, data, code } = params

        if (code === undefined) {
            this.logger.error('EDR returned no extract access code', { applicationId })

            return
        }

        try {
            await this.fopClosureApplicationDataRepository.update(dataId, { ...data, code })
        } catch (err) {
            this.logger.error('Failed to save the EDR extract access code', { err, applicationId })
        }
    }

    async removeDataSafe(dataId: Types.ObjectId): Promise<void> {
        try {
            await this.fopClosureApplicationDataRepository.remove(dataId)
        } catch (err) {
            this.logger.error('Failed to remove the application data', { err, dataId })
        }
    }

    private hasExpectedStatus(
        application: FopClosureApplication,
        expectedStatuses: readonly FopClosureApplicationDraftStatus[],
    ): application is FopClosureApplication & { status: FopClosureApplicationDraftStatus } {
        return expectedStatuses.some((status) => status === application.status)
    }
}

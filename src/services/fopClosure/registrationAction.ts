import { Logger } from '@diia-inhouse/types'

import EdrProvider from '#providers/edr/index.js'
import { CheckSubjectAutoStopResponse, EdrCheckSubjectAutoStopErrorCode, EdrCheckSubjectAutoStopErrorCodes } from '#providers/edr/types.js'

import { ProcessCode, ProcessCodes } from './fopClosure.types.js'
import { RegistrationActionCheckResult } from './registrationAction.types.js'

export default class FopClosureRegistrationActionService {
    private readonly errorCodeToProcessCodeRecord: Record<EdrCheckSubjectAutoStopErrorCode, ProcessCode> = {
        [EdrCheckSubjectAutoStopErrorCodes.SubjectNotFound]: ProcessCodes.EdrSubjectNotFoundByParameters,
        [EdrCheckSubjectAutoStopErrorCodes.SeveralSubjectsFound]: ProcessCodes.EdrSeveralSubjectsFound,
        [EdrCheckSubjectAutoStopErrorCodes.SubjectNotRegistered]: ProcessCodes.EdrSubjectNotRegistered,
        [EdrCheckSubjectAutoStopErrorCodes.UnfinishedRegistrationActions]: ProcessCodes.EdrUnfinishedRegistrationActions,
        [EdrCheckSubjectAutoStopErrorCodes.UnfinishedCaseTransfer]: ProcessCodes.EdrUnfinishedCaseTransfer,
        [EdrCheckSubjectAutoStopErrorCodes.RegistrationActionsBanned]: ProcessCodes.EdrRegistrationActionsBanned,
        [EdrCheckSubjectAutoStopErrorCodes.OperationForbidden]: ProcessCodes.EdrOperationForbidden,
    }

    constructor(
        private readonly logger: Logger,
        private readonly edrProvider: EdrProvider,
    ) {}

    async checkRegistrationAction(rnokpp: string): Promise<RegistrationActionCheckResult> {
        const response = await this.checkSubjectAutoStopSafe(rnokpp)
        if (!response) {
            return { isAllowed: false, processCode: ProcessCodes.EdrRegistryUnavailable }
        }

        const { rfId, errors } = response
        if (typeof rfId === 'number') {
            return { isAllowed: true, rfId }
        }

        if (!errors?.length) {
            return { isAllowed: false, processCode: ProcessCodes.EdrSubjectNotFound }
        }

        const processCode = errors.map(({ code }) => this.getProcessCode(code)).find((code) => code !== undefined)

        return { isAllowed: false, processCode: processCode ?? ProcessCodes.EdrRegistryUnavailable }
    }

    private async checkSubjectAutoStopSafe(rnokpp: string): Promise<CheckSubjectAutoStopResponse | undefined> {
        try {
            return await this.edrProvider.checkSubjectAutoStop(rnokpp)
        } catch (err) {
            this.logger.error('Failed to check the registration action in EDR', { err })

            return
        }
    }

    private getProcessCode(errorCode: number): ProcessCode | undefined {
        return this.isKnownErrorCode(errorCode) ? this.errorCodeToProcessCodeRecord[errorCode] : undefined
    }

    private isKnownErrorCode(errorCode: number): errorCode is EdrCheckSubjectAutoStopErrorCode {
        return errorCode in this.errorCodeToProcessCodeRecord
    }
}

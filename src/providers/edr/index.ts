import { ExternalCommunicator } from '@diia-inhouse/diia-queue'
import { ExternalCommunicatorError } from '@diia-inhouse/errors'
import { HttpStatusCode, Logger } from '@diia-inhouse/types'

import { AppConfig } from '#configs/config.types.js'
import { ExternalEvents } from '#configs/queue.types.js'

import {
    CheckSubjectAutoStopRequest,
    CheckSubjectAutoStopResponse,
    EdrServiceProvider,
    OperationExtractRequest,
    OperationExtractResponse,
    RegisterAutoStopRequest,
    RegisterAutoStopResponse,
    SearchSubjectsRequest,
    SearchSubjectsResponse,
    SearchSubjectsResult,
} from './types.js'
import {
    checkSubjectAutoStopResponseValidationSchema,
    operationExtractResponseValidationSchema,
    registerAutoStopResponseValidationSchema,
    searchSubjectsResponseValidationSchema,
} from './validation.js'

export default class EdrProvider implements EdrServiceProvider {
    constructor(
        private readonly logger: Logger,
        private readonly external: ExternalCommunicator,
        private readonly config: AppConfig,
    ) {}

    async searchSubjects(code: string): Promise<SearchSubjectsResult> {
        const event = ExternalEvents.SearchSubjects
        const request: SearchSubjectsRequest = { code }

        const { SubjectList = [], errors } = await this.external.receiveDirect<SearchSubjectsResponse>(event, request, {
            timeout: this.config.providers.edr.requestTimeoutMs,
            validationRules: searchSubjectsResponseValidationSchema,
        })

        if (errors?.code === HttpStatusCode.NOT_FOUND) {
            return { isFound: false }
        }

        if (errors) {
            this.logger.error('EDR returned an error', { event, registryCode: errors.code, innerCode: errors.inner_code })

            throw new ExternalCommunicatorError(errors.message ?? 'EDR error', errors.code, { event, innerCode: errors.inner_code })
        }

        return { isFound: true, subjects: SubjectList }
    }

    async checkSubjectAutoStop(rnokpp: string): Promise<CheckSubjectAutoStopResponse> {
        const event = ExternalEvents.CheckSubjectAutoStop
        const request: CheckSubjectAutoStopRequest = { rnokpp }

        return await this.external.receiveDirect<CheckSubjectAutoStopResponse>(event, request, {
            timeout: this.config.providers.edr.requestTimeoutMs,
            validationRules: checkSubjectAutoStopResponseValidationSchema,
        })
    }

    async registerAutoStop(request: RegisterAutoStopRequest): Promise<RegisterAutoStopResponse> {
        const event = ExternalEvents.RegisterAutoStop

        return await this.external.receiveDirect<RegisterAutoStopResponse>(event, request, {
            timeout: this.config.providers.edr.submissionTimeoutMs,
            validationRules: registerAutoStopResponseValidationSchema,
        })
    }

    async getOperationExtract(code: number, timeoutMs: number): Promise<string | undefined> {
        const event = ExternalEvents.OperationExtract
        const request: OperationExtractRequest = { code }

        const { file } = await this.external.receiveDirect<OperationExtractResponse>(event, request, {
            timeout: timeoutMs,
            validationRules: operationExtractResponseValidationSchema,
        })

        return file ?? undefined
    }
}

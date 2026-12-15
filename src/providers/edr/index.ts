import { ExternalCommunicator } from '@diia-inhouse/diia-queue'
import { ExternalCommunicatorError } from '@diia-inhouse/errors'
import { HttpStatusCode, Logger } from '@diia-inhouse/types'

import { AppConfig } from '#configs/config.types.js'
import { ExternalEvents } from '#configs/queue.types.js'

import {
    CheckSubjectAutoStopRequest,
    CheckSubjectAutoStopResponse,
    EdrServiceProvider,
    SubjectAutoStopExtractRequest,
    SubjectAutoStopExtractResponse,
    RegisterSubjectAutoStopRequest,
    RegisterSubjectAutoStopResponse,
    SearchSubjectsRequest,
    SearchSubjectsResponse,
    SearchSubjectsResult,
} from './types.js'
import {
    checkSubjectAutoStopResponseValidationSchema,
    subjectAutoStopExtractResponseValidationSchema,
    registerSubjectAutoStopResponseValidationSchema,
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
            this.logger.error('EDR failed to search the subject', { event, registryCode: errors.code, innerCode: errors.inner_code })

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

    async registerSubjectAutoStop(request: RegisterSubjectAutoStopRequest): Promise<RegisterSubjectAutoStopResponse> {
        const event = ExternalEvents.RegisterSubjectAutoStop

        return await this.external.receiveDirect<RegisterSubjectAutoStopResponse>(event, request, {
            timeout: this.config.providers.edr.submissionTimeoutMs,
            validationRules: registerSubjectAutoStopResponseValidationSchema,
        })
    }

    async getSubjectAutoStopExtract(code: number, timeoutMs: number): Promise<string | undefined> {
        const event = ExternalEvents.SubjectAutoStopExtract
        const request: SubjectAutoStopExtractRequest = { code }

        const {
            file,
            code: registryCode,
            errorMessage,
        } = await this.external.receiveDirect<SubjectAutoStopExtractResponse>(event, request, {
            timeout: timeoutMs,
            validationRules: subjectAutoStopExtractResponseValidationSchema,
        })

        if (registryCode || errorMessage) {
            this.logger.error('EDR did not return the FOP closure extract', { event, responseCode: registryCode, errorMessage })
        }

        return file ?? undefined
    }
}

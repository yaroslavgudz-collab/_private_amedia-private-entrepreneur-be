import { InternalServerError } from '@diia-inhouse/errors'
import { HttpStatusCode } from '@diia-inhouse/types'
import type { Utils } from '@diia-inhouse/utils'

import EdrProvider from '#providers/edr/index.js'
import {
    EdrRegisterSubjectAutoStopDocumentNumbers,
    EdrRegisterSubjectAutoStopDocumentTypes,
    EdrRegisterSubjectAutoStopErrorCodes,
    EdrRegistrationMessage,
    RegisterSubjectAutoStopRequest,
} from '#providers/edr/types.js'

import { FopClosureApplicationExpiredReasonCode, FopClosureApplicationReasonCodes } from '#models/fopClosureApplication.types.js'

import FopClosureEdrErrorService from './edrError.js'
import { EdrSubmissionNotRegistered, EdrSubmissionResult, SubmitApplicationParams } from './submission.types.js'

export default class FopClosureSubmissionService {
    private readonly unavailableRegistryCodes: ReadonlySet<number> = new Set([
        HttpStatusCode.FORBIDDEN,
        HttpStatusCode.INTERNAL_SERVER_ERROR,
        HttpStatusCode.BAD_GATEWAY,
        HttpStatusCode.SERVICE_UNAVAILABLE,
        HttpStatusCode.GATEWAY_TIMEOUT,
    ])

    private readonly firstAttemptRejectionErrorCodes: ReadonlySet<number> = new Set([
        EdrRegisterSubjectAutoStopErrorCodes.UnfinishedRegistrationActions,
        EdrRegisterSubjectAutoStopErrorCodes.UnfinishedCaseTransfer,
        EdrRegisterSubjectAutoStopErrorCodes.RegistrationActionsBanned,
        EdrRegisterSubjectAutoStopErrorCodes.OperationForbidden,
    ])

    private readonly repeatAttemptRejectionErrorCodes: ReadonlySet<number> = new Set([
        EdrRegisterSubjectAutoStopErrorCodes.UnfinishedCaseTransfer,
        EdrRegisterSubjectAutoStopErrorCodes.RegistrationActionsBanned,
    ])

    private readonly failureErrorCodes: readonly number[] = [
        EdrRegisterSubjectAutoStopErrorCodes.SubjectNotFound,
        EdrRegisterSubjectAutoStopErrorCodes.SeveralSubjectsFound,
        EdrRegisterSubjectAutoStopErrorCodes.InvalidInputFormat,
        EdrRegisterSubjectAutoStopErrorCodes.RequiredFieldMissing,
        EdrRegisterSubjectAutoStopErrorCodes.RedundantObject,
        EdrRegisterSubjectAutoStopErrorCodes.ApplicantObjectMissing,
        EdrRegisterSubjectAutoStopErrorCodes.DocumentsObjectMissing,
        EdrRegisterSubjectAutoStopErrorCodes.InvalidSendDocumentsTable,
        EdrRegisterSubjectAutoStopErrorCodes.InvalidApplicantType,
        EdrRegisterSubjectAutoStopErrorCodes.SignerFullNameMissing,
        EdrRegisterSubjectAutoStopErrorCodes.ApplicantFullNameMismatch,
        EdrRegisterSubjectAutoStopErrorCodes.SignerRnokppMissing,
        EdrRegisterSubjectAutoStopErrorCodes.RnokppMismatch,
        EdrRegisterSubjectAutoStopErrorCodes.FopFullNameMismatch,
    ]

    private readonly firstAttemptFailureErrorCodes: ReadonlySet<number> = new Set([
        ...this.failureErrorCodes,
        EdrRegisterSubjectAutoStopErrorCodes.SubjectNotRegistered,
    ])

    private readonly repeatAttemptFailureErrorCodes: ReadonlySet<number> = new Set(this.failureErrorCodes)

    constructor(
        private readonly utils: Utils,
        private readonly edrProvider: EdrProvider,
        private readonly fopClosureEdrErrorService: FopClosureEdrErrorService,
    ) {}

    async submitApplication(params: SubmitApplicationParams, isRepeatAttempt: boolean): Promise<EdrSubmissionResult> {
        const request = this.toRegisterSubjectAutoStopRequest(params)
        const { OpId, Code, errors, code, errorMessage } = await this.edrProvider.registerSubjectAutoStop(request)

        const primaryError = this.fopClosureEdrErrorService.getPrimaryError(errors ?? [])
        if (primaryError) {
            return isRepeatAttempt ? this.getRepeatAttemptErrorResult(primaryError) : this.getFirstAttemptErrorResult(primaryError)
        }

        if (code && this.unavailableRegistryCodes.has(code)) {
            throw new InternalServerError(`EDR is unavailable: ${code}`)
        }

        if (errorMessage) {
            return this.getNotRegisteredResult(FopClosureApplicationReasonCodes.SendingFailed, errorMessage)
        }

        if (typeof OpId !== 'number') {
            throw new InternalServerError('EDR registration failed: no OpId in the response')
        }

        return { isAccepted: true, opId: OpId, code: Code ?? undefined }
    }

    private getFirstAttemptErrorResult({ code, reason }: EdrRegistrationMessage): EdrSubmissionResult {
        if (this.firstAttemptRejectionErrorCodes.has(code)) {
            return { isAccepted: false, isRejected: true, rejectionReason: reason }
        }

        if (this.firstAttemptFailureErrorCodes.has(code)) {
            return this.getNotRegisteredResult(FopClosureApplicationReasonCodes.SendingFailed, reason)
        }

        return this.getNotRegisteredResult(FopClosureApplicationReasonCodes.SendingUnconfirmed, reason)
    }

    private getRepeatAttemptErrorResult({ code, reason }: EdrRegistrationMessage): EdrSubmissionResult {
        if (this.repeatAttemptRejectionErrorCodes.has(code)) {
            return { isAccepted: false, isRejected: true, rejectionReason: reason }
        }

        if (this.repeatAttemptFailureErrorCodes.has(code)) {
            return this.getNotRegisteredResult(FopClosureApplicationReasonCodes.SendingFailed, reason)
        }

        return this.getNotRegisteredResult(FopClosureApplicationReasonCodes.SendingUnconfirmed, reason)
    }

    private getNotRegisteredResult(reasonCode: FopClosureApplicationExpiredReasonCode, failureReason: string): EdrSubmissionNotRegistered {
        return { isAccepted: false, isRejected: false, reasonCode, failureReason }
    }

    private toRegisterSubjectAutoStopRequest(params: SubmitApplicationParams): RegisterSubjectAutoStopRequest {
        const { rfId, submittedAt, applicationHashedFile, applicationSignedItem, operationSignedItem } = params
        const clientId = this.utils.random.generateUUID()

        return {
            rfId,
            sign: operationSignedItem.signature,
            documents: [
                {
                    dtName: null,
                    docNumber: EdrRegisterSubjectAutoStopDocumentNumbers.WithoutNumber,
                    docDate: submittedAt.toISOString(),
                    docPublisher: null,
                    docDateFinal: null,
                    reqReqId: null,
                    docTypeExtension: null,
                    docType: EdrRegisterSubjectAutoStopDocumentTypes.Application,
                    clientId,
                    hash: applicationHashedFile.fileHash,
                },
            ],
            files: [{ clientId, file: applicationSignedItem.signature }],
        }
    }
}

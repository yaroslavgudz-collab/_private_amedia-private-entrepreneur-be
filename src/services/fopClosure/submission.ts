import { InternalServerError } from '@diia-inhouse/errors'
import type { Utils } from '@diia-inhouse/utils'

import EdrProvider from '#providers/edr/index.js'
import { EdrRegisterAutoStopDocumentNumbers, EdrRegisterAutoStopDocumentTypes, RegisterAutoStopRequest } from '#providers/edr/types.js'

import { EdrSubmissionResult, SubmitApplicationParams } from './submission.types.js'

export default class FopClosureSubmissionService {
    constructor(
        private readonly utils: Utils,
        private readonly edrProvider: EdrProvider,
    ) {}

    /**
     * TODO: чекаємо відповіді команди шлюзу: як aGateway передає 500 / 403 від ЄДР (docs/fopClosure/notes.md). Якщо як `errorMessage`, заява
     * одразу стане `expired` (`sending_failed`) без повторів, хоча 500 — тимчасова недоступність ЄДР, і подачу варто повторити.
     * Тут зміниться: 500 / 403 треба кидати як помилку, щоб workflow повторив подачу.
     */
    async submitApplication(params: SubmitApplicationParams): Promise<EdrSubmissionResult> {
        const response = await this.edrProvider.registerAutoStop(this.toRegisterAutoStopRequest(params))

        const lastError = response.errors?.at(-1)
        if (lastError) {
            return { isAccepted: false, isRequestInvalid: false, rejectionReason: lastError.reason }
        }

        const { OpId, Code, errorMessage } = response
        if (errorMessage) {
            return { isAccepted: false, isRequestInvalid: true, errorMessage }
        }

        if (typeof OpId !== 'number') {
            throw new InternalServerError('EDR registration failed: no OpId in the response')
        }

        return { isAccepted: true, opId: OpId, code: Code ?? undefined }
    }

    private toRegisterAutoStopRequest(params: SubmitApplicationParams): RegisterAutoStopRequest {
        const { rfId, submittedAt, applicationHashedFile, applicationSignedItem, operationSignedItem } = params
        const clientId = this.utils.random.generateUUID()

        return {
            rfId,
            sign: operationSignedItem.signature,
            documents: [
                {
                    dtName: null,
                    docNumber: EdrRegisterAutoStopDocumentNumbers.WithoutNumber,
                    docDate: submittedAt.toISOString(),
                    docPublisher: null,
                    docDateFinal: null,
                    reqReqId: null,
                    docTypeExtension: null,
                    docType: EdrRegisterAutoStopDocumentTypes.Application,
                    clientId,
                    hash: applicationHashedFile.fileHash,
                },
            ],
            files: [{ clientId, file: applicationSignedItem.signature }],
        }
    }
}

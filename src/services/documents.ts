import { clientCallOptions } from '@diia-inhouse/diia-app'

import { DocumentsServiceClient, GetDocumentsToProcessResponse } from '@diia-inhouse/documents-service-client'
import { HttpStatusCode, UserTokenData } from '@diia-inhouse/types'
import { type Utils } from '@diia-inhouse/utils'

import {
    IdentityDocumentType,
    IdentityDocumentTypeToDocumentsToProcessKey,
    IdentityDocumentsToProcess,
    identityDocumentTypes,
} from './documents.types.js'

export default class DocumentsService {
    constructor(
        private readonly utils: Utils,
        private readonly documentsServiceClient: DocumentsServiceClient,
    ) {}

    async getIdentityDocumentsToProcess(user: UserTokenData): Promise<IdentityDocumentsToProcess[]> {
        const response = await this.fetchIdentityDocuments(user)

        return identityDocumentTypes.map((documentType) => this.getDocumentsOfType(response, documentType))
    }

    private async fetchIdentityDocuments(user: UserTokenData): Promise<GetDocumentsToProcessResponse> {
        const callOptions = clientCallOptions({ session: this.utils.application.makeSession(user) })

        return await this.documentsServiceClient.getDocumentsToProcess({ documentTypes: identityDocumentTypes }, callOptions)
    }

    private getDocumentsOfType(response: GetDocumentsToProcessResponse, documentType: IdentityDocumentType): IdentityDocumentsToProcess {
        const documentsOfType = response[IdentityDocumentTypeToDocumentsToProcessKey[documentType]]
        if (!documentsOfType) {
            return { documentType, status: HttpStatusCode.OK, data: [] }
        }

        const { status, data } = documentsOfType

        return { documentType, status, data }
    }
}

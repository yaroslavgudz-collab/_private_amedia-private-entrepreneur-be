import { DocStatus } from '@diia-inhouse/types'

import UserService from './user.js'
import { DocumentTypes } from './user.types.js'

export default class UserDocumentsService {
    constructor(private readonly userService: UserService) {}

    async hasUserTaxpayerCard(userIdentifier: string): Promise<boolean> {
        const { hasDocuments } = await this.userService.hasDocuments({
            userIdentifier,
            filters: [{ oneOf: [{ documentType: DocumentTypes.TaxpayerCard, docStatus: [DocStatus.Ok] }] }],
        })

        return hasDocuments
    }
}

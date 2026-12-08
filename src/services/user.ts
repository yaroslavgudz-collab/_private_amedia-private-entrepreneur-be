import { HasDocumentsRequest, HasDocumentsResponse, UserServiceClient } from '@diia-inhouse/user-service-client'

export default class UserService {
    constructor(private readonly userServiceClient: UserServiceClient) {}

    async hasDocuments(params: HasDocumentsRequest): Promise<HasDocumentsResponse> {
        return await this.userServiceClient.hasDocuments(params)
    }
}

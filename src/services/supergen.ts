import { CreatePdfRequest, GenerateGenericPdfResponse, SupergenClient } from '@diia-inhouse/super-gen-client'

export default class SupergenService {
    constructor(private readonly supergenClient: SupergenClient) {}

    async createPdf(params: CreatePdfRequest): Promise<string> {
        const result: GenerateGenericPdfResponse = await this.supergenClient.createPdf(params)

        return result.file
    }
}

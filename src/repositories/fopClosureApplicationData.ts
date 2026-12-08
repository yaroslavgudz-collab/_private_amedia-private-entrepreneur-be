import { EncryptedStorageService, Types } from '@diia-inhouse/db'

import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { AppConfig } from '#configs/config.types.js'

export default class FopClosureApplicationDataRepository {
    constructor(
        private readonly config: AppConfig,
        private readonly encryptedStorage: EncryptedStorageService,
    ) {}

    async create(data: ApplicationData): Promise<Types.ObjectId> {
        const dataId = await this.encryptedStorage.save(data, this.config.fopClosure.application.applicationDataTtlMs)

        return new Types.ObjectId(dataId)
    }

    async get(dataId: Types.ObjectId): Promise<ApplicationData> {
        return await this.encryptedStorage.get<ApplicationData>(dataId.toString())
    }

    async getSafe(dataId: Types.ObjectId): Promise<ApplicationData | undefined> {
        return await this.encryptedStorage.getSafe<ApplicationData>(dataId.toString())
    }

    async update(dataId: Types.ObjectId, data: ApplicationData): Promise<void> {
        await this.encryptedStorage.update(dataId.toString(), data)
    }

    async setResultExpiration(dataId: Types.ObjectId): Promise<void> {
        await this.encryptedStorage.setExpiration(dataId.toString(), this.config.fopClosure.application.resultDataTtlMs)
    }

    async remove(dataId: Types.ObjectId): Promise<void> {
        await this.encryptedStorage.remove(dataId.toString())
    }
}

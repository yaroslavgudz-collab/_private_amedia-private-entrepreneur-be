import { EncryptedStorage, Model, encryptedStorageSchema, model, models } from '@diia-inhouse/db'

export default (models.EncryptedStorage as Model<EncryptedStorage>) || model('EncryptedStorage', encryptedStorageSchema)

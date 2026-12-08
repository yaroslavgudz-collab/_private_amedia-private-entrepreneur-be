import { HashedFile, SignedItem } from '@diia-inhouse/types'

export interface ApplicationData {
    lastName: string
    firstName: string
    middleName?: string
    rnokpp: string
    phoneNumber: string
    email: string
    hashedFiles?: HashedFile[]
    signedItems?: SignedItem[]
    code?: number
}

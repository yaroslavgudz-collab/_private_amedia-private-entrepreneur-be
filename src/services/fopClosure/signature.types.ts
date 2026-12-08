import { Types } from '@diia-inhouse/db'
import { FileToHash, SignAlgo } from '@diia-inhouse/diia-signature-service-client'
import { HashedFile, SignedItem, UserActionHeaders, UserTokenData } from '@diia-inhouse/types'

import { FopClosureApplication } from '#models/fopClosureApplication.types.js'
import { ApplicationData } from '#models/fopClosureApplicationData.types.js'

import { FinalScreenCode, NextStep, ProcessCode } from './fopClosure.types.js'

export interface GetSignableHashedFilesParams {
    user: UserTokenData
    applicationId: string
    processId: string
    nfc?: boolean
    headers: UserActionHeaders
}

export interface SignableHashedFilesAllowed {
    hashedFiles: HashedFile[]
    signAlgo: SignAlgo
}

export interface SignableHashedFilesRefused {
    hashedFiles: []
    processCode: ProcessCode
}

export type SignableHashedFiles = SignableHashedFilesAllowed | SignableHashedFilesRefused

export interface SaveApplicationSignatureParams {
    userIdentifier: string
    applicationId: string
    signedItems: SignedItem[]
    headers: UserActionHeaders
}

export interface SaveApplicationSignatureAllowed {
    nextStep: NextStep
    code: FinalScreenCode
}

export interface SaveApplicationSignatureRefused {
    processCode: ProcessCode
}

export type SaveApplicationSignatureResult = SaveApplicationSignatureAllowed | SaveApplicationSignatureRefused

export interface HashApplicationFilesParams {
    userIdentifier: string
    application: FopClosureApplication
    dataId: Types.ObjectId
    data: ApplicationData
    headers: UserActionHeaders
}

export interface ValidateSignedItemsParams {
    userIdentifier: string
    application: FopClosureApplication
    hashedFiles: HashedFile[]
    signedItems: SignedItem[]
    headers: UserActionHeaders
}

export type FileToSign = FileToHash

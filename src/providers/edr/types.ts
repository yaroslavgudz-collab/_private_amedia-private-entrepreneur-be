import { HttpStatusCode } from '@diia-inhouse/types'

export const EdrSubjectStates = {
    Registered: 1,
} as const

export interface SearchSubjectsRequest {
    code: string
}

export interface EdrSubject {
    id?: number
    state?: number
    state_text?: string
    code?: string
    name?: string
    url?: string
}

export interface EdrError {
    code: HttpStatusCode
    message?: string
    inner_code?: number
    inner_message?: string
}

export interface SearchSubjectsResponse {
    SubjectList?: EdrSubject[]
    errors?: EdrError
}

export const EdrRegistrationMessageLevels = {
    Error: 'ERROR',
    Warning: 'WARNING',
    Info: 'INFO',
} as const

export interface EdrRegistrationMessage {
    id?: string | null
    code: number
    reason: string
    level?: string | null
    causeBy?: string | null
}

export const EdrCheckSubjectAutoStopErrorCodes = {
    SubjectNotFound: 10000,
    SeveralSubjectsFound: 10001,
    SubjectNotRegistered: 10002,
    UnfinishedRegistrationActions: 10003,
    UnfinishedCaseTransfer: 10004,
    RegistrationActionsBanned: 10005,
    OperationForbidden: 10006,
} as const

export type EdrCheckSubjectAutoStopErrorCode = (typeof EdrCheckSubjectAutoStopErrorCodes)[keyof typeof EdrCheckSubjectAutoStopErrorCodes]

export const EdrRegisterSubjectAutoStopErrorCodes = {
    ...EdrCheckSubjectAutoStopErrorCodes,
    InvalidInputFormat: 9002,
    RequiredFieldMissing: 9003,
    RedundantObject: 10007,
    ApplicantObjectMissing: 10008,
    DocumentsObjectMissing: 10009,
    InvalidSendDocumentsTable: 10010,
    InvalidApplicantType: 10011,
    SignerFullNameMissing: 10012,
    ApplicantFullNameMismatch: 10013,
    SignerRnokppMissing: 10014,
    RnokppMismatch: 10015,
    FopFullNameMismatch: 10017,
} as const

export type EdrRegisterSubjectAutoStopErrorCode =
    (typeof EdrRegisterSubjectAutoStopErrorCodes)[keyof typeof EdrRegisterSubjectAutoStopErrorCodes]

export interface CheckSubjectAutoStopRequest {
    rnokpp: string
}

export interface CheckSubjectAutoStopResponse {
    errors?: EdrRegistrationMessage[] | null
    rfId?: number | null
}

export const EdrRegisterSubjectAutoStopDocumentNumbers = {
    // oxlint-disable-next-line @diia-inhouse/locale/no-hardcoded-cyrillic
    WithoutNumber: 'б/н',
} as const

export const EdrRegisterSubjectAutoStopDocumentTypes = {
    Application: 612,
} as const

export interface RegisterSubjectAutoStopDocument {
    dtName: null
    docNumber: string
    docDate: string
    docPublisher: null
    docDateFinal: null
    reqReqId: null
    docTypeExtension: null
    docType: number
    /** GUID generated on our side; links the document to its file in `files[]` */
    clientId: string
    hash: string
}

export interface RegisterSubjectAutoStopFile {
    clientId: string
    file: string
}

export const EdrOperationObjectNames = {
    Person: 'person',
    Applicant: 'person.applicant',
    DocumentsGroup: 'person.sendDocumentsGroup',
} as const

export const EdrApplicantTypes = {
    EApplicant: 47,
} as const

export const EdrSendDocumentsTables = {
    RegistrationCard: 2,
} as const

export interface EdrOperationObject<TAttributes> {
    name: string
    objects: []
    attributes: TAttributes
    opId: null
}

export interface EdrOperationApplicantAttributes {
    applicantType: number
    pdSurname: string
    pdName: string
    pdParentName: string | null
    appPhone: string
    appEmail: string
}

export interface EdrOperationDocumentsGroupAttributes {
    sendDocumentsTable: number
}

export interface EdrOperationData {
    name: string
    objects: [EdrOperationObject<EdrOperationApplicantAttributes>, EdrOperationObject<EdrOperationDocumentsGroupAttributes>]
    attributes: Record<string, never>
    opId: null
}

export interface RegisterSubjectAutoStopRequest {
    rfId: number
    sign: string
    documents: RegisterSubjectAutoStopDocument[]
    files: RegisterSubjectAutoStopFile[]
}

export interface RegisterSubjectAutoStopResponse {
    OpId?: number | null
    Code?: number | null
    InternalRfNum?: string | null
    errors?: EdrRegistrationMessage[] | null
    code?: number | null
    errorMessage?: string | null
}

export interface SubjectAutoStopExtractRequest {
    code: number
}

export interface SubjectAutoStopExtractResponse {
    file?: string | null
    code?: number | null
    errorMessage?: string | null
}

export interface SearchSubjectsFound {
    isFound: true
    subjects: EdrSubject[]
}

export interface SearchSubjectsNotFound {
    isFound: false
}

export type SearchSubjectsResult = SearchSubjectsFound | SearchSubjectsNotFound

export interface EdrServiceProvider {
    searchSubjects(code: string): Promise<SearchSubjectsResult>
    checkSubjectAutoStop(rnokpp: string): Promise<CheckSubjectAutoStopResponse>
    registerSubjectAutoStop(request: RegisterSubjectAutoStopRequest): Promise<RegisterSubjectAutoStopResponse>
    getSubjectAutoStopExtract(code: number, timeoutMs: number): Promise<string | undefined>
}

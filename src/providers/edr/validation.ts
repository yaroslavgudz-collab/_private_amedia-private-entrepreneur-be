import { ValidationSchema } from '@diia-inhouse/validators'

import {
    CheckSubjectAutoStopResponse,
    EdrError,
    EdrRegistrationMessage,
    EdrSubject,
    SubjectAutoStopExtractResponse,
    RegisterSubjectAutoStopResponse,
    SearchSubjectsResponse,
} from './types.js'

const edrSubjectValidationSchema: ValidationSchema<EdrSubject> = {
    id: { type: 'number', optional: true },
    state: { type: 'number', optional: true },
    state_text: { type: 'string', optional: true },
    code: { type: 'string', optional: true },
    name: { type: 'string', optional: true },
    url: { type: 'string', optional: true },
}

const edrErrorValidationSchema: ValidationSchema<EdrError> = {
    code: { type: 'number' },
    message: { type: 'string', optional: true },
    inner_code: { type: 'number', optional: true },
    inner_message: { type: 'string', optional: true },
}

export const searchSubjectsResponseValidationSchema: ValidationSchema<SearchSubjectsResponse> = {
    SubjectList: { type: 'array', optional: true, items: { type: 'object', props: edrSubjectValidationSchema } },
    errors: { type: 'object', optional: true, props: edrErrorValidationSchema },
}

const edrRegistrationMessageValidationSchema: ValidationSchema<EdrRegistrationMessage> = {
    id: { type: 'string', optional: true },
    code: { type: 'number' },
    reason: { type: 'string' },
    level: { type: 'string', optional: true },
    causeBy: { type: 'string', optional: true },
}

const edrRegistrationMessagesValidationRule = {
    type: 'array',
    optional: true,
    items: { type: 'object', props: edrRegistrationMessageValidationSchema },
} as const

export const checkSubjectAutoStopResponseValidationSchema: ValidationSchema<CheckSubjectAutoStopResponse> = {
    errors: edrRegistrationMessagesValidationRule,
    rfId: { type: 'number', optional: true },
}

export const registerSubjectAutoStopResponseValidationSchema: ValidationSchema<RegisterSubjectAutoStopResponse> = {
    OpId: { type: 'number', optional: true },
    Code: { type: 'number', optional: true },
    InternalRfNum: { type: 'string', optional: true },
    errors: edrRegistrationMessagesValidationRule,
    code: { type: 'number', optional: true },
    errorMessage: { type: 'string', optional: true },
}

export const subjectAutoStopExtractResponseValidationSchema: ValidationSchema<SubjectAutoStopExtractResponse> = {
    file: { type: 'string', optional: true },
    code: { type: 'number', optional: true },
    errorMessage: { type: 'string', optional: true },
}

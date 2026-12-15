export const NextSteps = {
    ApplicationClosureContacts: 'application_closure_contacts',
    ApplicationClosureData: 'application_closure_data',
    FinalScreen: 'final_screen',
} as const

export type NextStep = (typeof NextSteps)[keyof typeof NextSteps]

export const ActionTypes = {
    Back: 'back',
    Faq: 'faq',
    Home: 'home_fop_closure',
    ApplicationClosureStart: 'application_closure_start',
    ApplicationClosureContacts: 'application_closure_contacts',
    ApplicationClosureData: 'application_closure_data',
    ApplicationClosureSaveContacts: 'application_closure_save_contacts',
    PdfApplicationClosure: 'pdf_application_closure',
    PdfResultApplicationClosure: 'pdf_result_application_closure',
    CancelApplicationClosure: 'cancel_application_closure',
    FopDetails: 'fop_details',
    Sign: 'sign',
} as const

export type ActionType = (typeof ActionTypes)[keyof typeof ActionTypes]

export const HomeActionSubtypes = {
    NewApplication: 'newApplication',
} as const

export const FinalScreenCodes = {
    FopClosureSuccess: 'fopClosureSuccess',
    FopClosureCancelled: 'fopClosureCancelled',
} as const

export type FinalScreenCode = (typeof FinalScreenCodes)[keyof typeof FinalScreenCodes]

export const ProcessCodes = {
    /**
     * Податковий номер не пройшов перевірку - Будь ласка, зверніться до банку, за яким ви авторизувалися в Дії, для перевірки
     * даних. Якщо в банку всі дані правильні — зверніться до найближчої податкової служби
     */
    RnokppNotVerified: 115101001,
    /** Реєстр недоступний - Єдиний державний реєстр тимчасово недоступний. Спробуйте, будь ласка, пізніше */
    EdrRegistryUnavailable: 115101003,
    /** Дані не знайдено - Єдиний державний реєстр не містить відомостей про суб'єкт господарювання за вашим РНОКПП */
    EdrSubjectNotFound: 115101004,
    /** Реєстр недоступний - Демографічний реєстр тимчасово недоступний. Спробуйте, будь ласка, пізніше */
    DemographicRegistryUnavailable: 115101005,
    /** Послуга недоступна - Відсутній документ, що посвідчує особу: ID-картка, закордонний паспорт або посвідка на проживання */
    MissingIdentityDocuments: 115101007,
    /** Ви вже подали нову заяву - Нову заяву зараз опрацьовують, і ми повідомимо, щойно буде результат */
    NewerApplicationSubmitted: 115111001,
    /** Заяву вже подано - Ви вже маєте подану заяву на закриття ФОП */
    ApplicationAlreadySubmitted: 115111002,
    /** Неможливо здійснити реєстраційну дію - Не знайдений суб'єкт за вказаними параметрами */
    EdrSubjectNotFoundByParameters: 115111003,
    /** Неможливо здійснити реєстраційну дію - Знайдено 2 суб'єктів, які задовольняють результатам пошуку */
    EdrSeveralSubjectsFound: 115111004,
    /** Неможливо здійснити реєстраційну дію - Суб'єкти не знаходяться у стані «Зареєстровано» */
    EdrSubjectNotRegistered: 115111005,
    /** Неможливо здійснити реєстраційну дію - В реєстрі наявні незавершені дії щодо суб'єкта */
    EdrUnfinishedRegistrationActions: 115111006,
    /** Неможливо здійснити реєстраційну дію - Не повинно бути незавершеної передачі реєстраційної справи до іншого ОДР */
    EdrUnfinishedCaseTransfer: 115111007,
    /** Неможливо здійснити реєстраційну дію - Наявні активні заборони проведення реєстраційних дій для суб'єкта */
    EdrRegistrationActionsBanned: 115111008,
    /** Неможливо здійснити реєстраційну дію - Виконання операції заборонено для даного суб'єкта */
    EdrOperationForbidden: 115111009,
    /** Статус заяви було змінено - Перевірте інформацію, щоб продовжити */
    ApplicationStatusChanged: 115111010,
    /** Скасувати заяву? - Заяву можна подати повторно, але доведеться почати заново */
    CancelApplicationConfirmation: 115111011,
} as const

export type ProcessCode = (typeof ProcessCodes)[keyof typeof ProcessCodes]

export interface ApplicationStatusChanged {
    isStatusChanged: true
    processCode: ProcessCode
}

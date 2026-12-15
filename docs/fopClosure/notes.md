# Нотатки в коді (WARN / TODO / BA)

Реєстр inline-коментарів у коді, позначених тегами `WARN`/`TODO`/`BA` — щоб бачити повний
список таких місць в одному місці, не проглядаючи кожен файл окремо.

Це окремо від `docs/fopClosure/discrepancies.md` — там реєструються суперечності між джерелами
(документи, продуктова дока, конвенції репо) з рішенням, яке з них правильне. Тут —
конкретні місця в коді, на які варто зважати під час подальшої розробки чи рев'ю.

## Легенда тегів

- **WARN** — місце з прихованим ризиком/пасткою (наприклад, свідома одруківка з джерела,
  нетиповий edge case, щось що легко "поправити" помилково).
- **TODO** — конкретна незроблена робота, яку треба зробити пізніше.
- **BA** — питання, що потребує підтвердження бізнес-аналітика/продукту.

---

## TODO — подача в ЄДР: ідемпотентність і помилки шлюзу

**Де:** `src/services/fopClosure/submission.ts` (`submitApplication`, `toRegisterSubjectAutoStopRequest`),
`src/providers/edr/types.ts` (`RegisterSubjectAutoStopRequest`).

**Суть:** workflow подає заяву через `register-subject-auto-stop` (до 13.12.2026 — `register-auto-stop`) з Фази 7 (24.11.2026). Підпис погоджено з ПМ
30.11.2026: `sign` — внутрішній підпис «Даних операції», `files[].file` — внутрішній підпис з PDF заяви,
`documents[].hash` — hash PDF від Дія.Підпису, поля без значення (`dtName`, `docPublisher`,
`docDateFinal`, `reqReqId`, `docTypeExtension`) — `null`. Відкрите:

- що ЄДР приймає саме такий формат, перевіряємо на тестовому ЄДР;
- як шлюз віддає 500 / 403 від ЄДР: закрито 13.12.2026. За Confluence 13.12 ЄДР передає їх у відповіді як `code`
  разом з `errorMessage`; 403 / 500 / 502 / 503 / 504 повторюємо, інший `errorMessage` → `sending_failed`;
- ідемпотентність: повтор після технічної помилки йде з новим `clientId`, і як ЄДР відповідає на
  повторну подачу, не описано. Тайм-аут подачі окремий (`FOP_CLOSURE_EDR_SUBMISSION_TIMEOUT`, 30 с,
  30.11.2026), але ЄДР може провести припинення й після нього. ЄДР і ПМ 03.12.2026: якщо перша подача
  пройшла, повторна не пройде; окремої обробки не робимо (`docs/fopClosure/ba-questions.md`). Перевірити на тестовому
  ЄДР (D4 у `_private_amedia-fop-closure-be/docs/code-docs-refactoring.md`). 07.12.2026 ревюер і ПМ: ризик прийнято, автоматичної обробки
  немає, вирішується вручну через адміністратора ЄДР (R2-1 у `_private_amedia-fop-closure-be/docs/docs-refactoring.md`, доки v38);
- `docNumber` «б/н» — константа `EdrRegisterSubjectAutoStopDocumentNumbers` у `src/providers/edr/types.ts` з
  `oxlint-disable-next-line @diia-inhouse/locale/no-hardcoded-cyrillic`, як тексти для ЄДРВВ у ветеранів
  (`veteranExtract/result.types.ts`): це значення для зовнішнього реєстру, а не текст для користувача.

## TODO — івент `private-entrepreneur.search-subjects` та інші івенти ЄДР

**Де:** `src/configs/queue.types.ts` (`ExternalEvents`), `src/configs/queue.ts`, `src/providers/edr/`.

**Суть:** назви, exchange `TopicExternalTaxCabinet` і формати — з Confluence v3 «Інтеграції з ЄДР».
Жоден сервіс ці івенти ще не використовує, тож чи налаштовані вони на шлюзі, невідомо (🟡 у
`docs/fopClosure/ba-questions.md`). `searchSubjects` з 27.11.2026 використовує домашній екран.

## WARN — `null` у відповідях ЄДР

**Де:** `src/providers/edr/types.ts` (`EdrRegistrationMessage`, відповіді `check-subject-auto-stop`,
`register-subject-auto-stop`, `subject-auto-stop-extract`), `src/services/fopClosure/registrationAction.ts`.

**Суть:** за «Протоколом Автоприпинення ФОП» (18.11.2026) ЄДР передає атрибут без значення як
`null`. Валідація (`fastest-validator`) пропускає `null` в optional-полях, а дефолти деструктуризації
(`errors = []`) на `null` не спрацьовують. Тому в типах ці поля `| null`, `rfId` перевіряємо через
`typeof`, а масиви — через `?? []`. У Фазі 7 так само для `register-subject-auto-stop`.

У прикладі протоколу для 10011 є `"causeBy": "null"`, тобто `null` рядком. Для рядкових полів
(`id`, `level`, `causeBy`) це нічого не ламає. Якщо ж рядок `"null"` прийде в числове поле або замість
масиву, відповідь не пройде валідацію і ми обробимо її як недоступність ЄДР (ххх101003 / ретрай
подачі). Реальні відповіді з dev-шлюзу варто звірити, щойно вони з'являться.

## WARN — «Дані операції» і формат телефону для ЄДР

**Де:** `src/services/fopClosure/edrDataMapper.ts` (`getOperationDataFile`, `toEdrPhoneNumber`),
`src/services/fopClosure/signature.ts` (`getFilesToSign`).

**Суть:** з 13.12.2026 застосунок надсилає телефон як `380XXXXXXXXX` (без «+»), сервер додає «+» перед збереженням.
Другим файлом на підпис іде JSON «Даних операції» (Confluence «Метод реєстрації припинення
ФОП в ЄДР») з ПІБ і контактами (`appPhone`, `appEmail`), з `isRequireInternalSign: true`, як і PDF.
JSON формується на «Підписати» з даних чернетки, тож контакти в ньому ті, що збережені на «Далі».
Телефон зберігаємо як `+380XXXXXXXXX`, а в JSON перетворюємо на `+38(0XX)-XXX-XX-XX`, як у прикладі
протоколу (невірний формат ЄДР відхиляє з кодом 9002). Екран «Контактні дані» приймає лише
український номер; інший формат пішов би як є.

## TODO — коди, яких немає в Confluence

**Де:** `src/services/fopClosure/fopClosure.types.ts` (`ProcessCodes`), `notification.types.ts`
(`MessageTemplateCodes`).

**Зараз (06.12.2026):** Confluence v6 призначив префікси: коди процесингу 115…, нотифікації 183…; у коді — за
v6. Невалідний підпис — код Дія.Підпису 19101013 «Documents integrity violated» (`AccessDeniedError` з
`validateHashSignaturesV1`): доходить до застосунку як є, як в інших послугах, тож TODO в `signature.ts` прибрано
06.12.2026.

**03.12.2026:** Confluence v5 дав номери всім попапам, тимчасові 199001–199011 замінено (B1 у
`_private_amedia-fop-closure-be/docs/code-docs-refactoring.md`): 111002 «Заяву вже подано», 111010 «Статус заяви було змінено», 111011
підтвердження скасування, 101006 NFC, 101007 документ, 111003–111009 відмови ЄДР 10000–10006. Лишається:
префікса ххх досі немає, числа — як у Confluence; невалідний підпис — платформна помилка, коду в
Confluence немає (TODO в `signature.ts`). Нижче — історія.

**Суть:** там, де Sequence чекає processCode, а коду в Confluence немає, поки кидаємо платформну
помилку, як у CN. Коди з Confluence — числа без префікса ххх. Обидва пункти — 🟡 «Коди процесингу,
яких немає в Confluence» у `docs/fopClosure/ba-questions.md`. Серед них і підпис чернетки, у якої «Далі» на
«Контактних даних» тим часом замінив PDF (`signature.ts`, `handleRepeatedSaving`, 22.11.2026).

**Дизайн v3 (26.11.2026):** для попапів дизайну, яких немає в Confluence, — тимчасові коди
199001–199011 в `ProcessCodes` під одним TODO: «Заяву вже подано» (`creation.ts`), «Статус заяви було
змінено» (`contacts.ts`, `confirmation.ts` і hashes у `signature.ts` за `isStatusChanged` з `data.ts`
`getDraftWithData`; `signature.ts` для скасованої заяви), е-документ і NFC на «Підписати» (`signature.ts`),
відмови ЄДР 10000–10006 (`registrationAction.ts`). 199001 `CreateApplication` повертає у відповіді
`{ processCode }`, як ветерани (`createOrder`). 199002 на «Контактних даних» з 27.11.2026, на
екрані перевірки даних і при скасуванні не `draft` (`cancellation.ts`) з 28.11.2026 теж повертаємо,
а не кидаємо: екрани і скасування — через вюшку (`sharedProcessCodeView`), як ветерани, а «Далі» —
у відповіді `{ processCode }`.
На hashes з 01.12.2026 199002 теж повертаємо у відповіді `{ processCode, hashedFiles: [] }`, як
відмови ЄДР, а на збереженні підпису для скасованої заяви, `draft` до «Далі» і підпису старого PDF
(hashes прибрало повторне «Далі» або воно замінило PDF під час валідації підпису) — `{ processCode }`
(01.12.2026).

## TODO — значення для Дія.Підпису

**Де:** `src/configs/config.ts` (`fopClosure.publicServiceCode`, `fopClosure.signature.documents`,
`fopClosure.signature.recipient`).

**Суть:** тимчасові значення, поки ПМ не дасть реальні (🟡 «Дія.Підпис: назва документа, отримувач і
код послуги» у `docs/fopClosure/ba-questions.md`). Назва документа й отримувач читаються з env
(`FOP_CLOSURE_SIGNATURE_*`) зі значеннями за замовчуванням, як у CN.

## TODO — TTL зашифрованих даних заяви

**Де:** `src/configs/config.ts` (`fopClosure.application.applicationDataTtlMs`; загальний TODO «погодити всі
значення fopClosure та providers»).

**Суть:** дані живуть 72 години від створення чернетки (`FOP_CLOSURE_APPLICATION_DATA_TTL`, з 03.12.2026
за п.9 рев'ю, доки v22; було 50). Чернетка живе до 24 годин (`FOP_CLOSURE_DRAFT_TTL`), `sending` — ще до 24
годин (`FOP_CLOSURE_STATUS_TIME_EXPIRED`), разом 48, тож останній повтор подачі має 24 години запасу і не
покладається на запас TTL-індексу бібліотеки (`docs/fopClosure/deviations.md`). Виписку workflow запитує однією
спробою одразу після `accepted`, а далі її запитує домашній екран за `Code`, який лежить у тих самих даних.
Після результату строк усього запису рахується заново: `FOP_CLOSURE_APPLICATION_RESULT_DATA_TTL` (31 день,
28.11.2026). Значення ще треба погодити з ПМ.

## TODO — резервне скасування чернеток розкладом

**Де:** `src/configs/config.ts` (`outdatedDraftAgeMs`, `FOP_CLOSURE_OUTDATED_DRAFT_AGE`,
`batchDocumentsSize`, `FOP_CLOSURE_BATCH_DOCUMENTS_SIZE`), `src/worker/activities/fopClosure/application.ts`
(`cancelOutdatedDrafts`, `closeOutdatedApplications`), `src/worker/workflows/fopClosure/applicationsTtl.ts`,
`src/worker/schedules/fopClosure/applicationsTtl.ts`.

**Суть:** щогодини (з 29.11.2026; було раз на добу) розклад скасовує (`cancelled_by_system`) чернетки,
старші за 48 годин, яких не скасував таймер workflow (workflow впав чи не стартував), і шле workflow
сигнал. У тому ж запуску, незалежно, переводить у `closed` заяви `accepted` / `rejected` / `expired`,
старші за `FOP_CLOSURE_APPLICATION_CLOSED` (30 днів): workflow заяви більше не чекає цих 30 днів
(`_private_amedia-fop-closure-be/docs/sdd-sequence-component-upt.md`). З 03.12.2026 (рев'ю, п.4 і п.13) ще дві задачі:
`resumeSendingApplications` — заяви в `sending` довше за `FOP_CLOSURE_RETRY_INTERVAL` (1 год) отримують
`signalWithStart` `applicationSigned` (RejectDuplicate); `cleanupFinishedApplications` — `closed` /
`cancelled`, старші за `FOP_CLOSURE_CLOSED_RETENTION_YEARS` (5 років), видаляються повністю. Усі задачі
читають заяви пачками по `FOP_CLOSURE_BATCH_DOCUMENTS_SIZE` (50), доки ті не закінчаться (відновлення —
по `applicationId`, бо статус заяв не змінюється); ліміт activity 10 хвилин, без повторів — пропущене
доробить наступний запуск. Розмір пачки — як `EUROPROTOCOL_BATCH_DOCUMENTS_SIZE` у Європротоколі. Push
ххх111004 при скасуванні чернетки розкладом шлемо з 03.12.2026, як таймер workflow (Confluence v5, B2).
`OUTDATED_DRAFT_AGE` і `CLOSED_RETENTION_YEARS` немає в Confluence, значення треба погодити. Розклад реєструє
`npm run schedules:sync`.

## TODO — action кнопок, яких немає в Confluence

**Де:** `src/views/fopClosure/home/application/view.ts`.

**Суть:** `ActionTypes` звірено з Confluence «Мобільні API» v5 (03.12.2026): назви збігаються. «Перейти до
підпису» в картці «ОЧІКУЄ ПІДПИСУ» (`signatureAwaiting`) веде на `application_closure_data`, а «Продовжити» в
картці «ОЧІКУЄ ЗАВЕРШЕННЯ» — на `application_closure_contacts`, обидві з `resource: applicationId` (обидва action
є в Confluence v5, без TODO). «Скасувати заяву» на картках чернетки веде на `cancel_application_closure` з
`resource: applicationId` (дизайн v3). «Виписка про закриття ФОП» (Фаза 7) — `pdf_result_application_closure`
(Confluence «Отримання домашнього екрану» v5). Лишився один TODO: «До інформації ФОП» у «ГОТОВО» (дизайн v4)
не показуємо, поки action не описаний — 🟡 у `docs/fopClosure/ba-questions.md`.

## WARN — плейсхолдер причини відмови в push ххх111001

**Де:** `src/services/fopClosure/notification.ts` (`notifyAboutApplicationRejected`).

**Суть:** Confluence «Нотифікації» називає плейсхолдер `{REJECT_REASON}`, а в платформі
(`TemplateStub`) є лише `{REASON}`. Шаблон треба реєструвати з `{REASON}` (Фаза 8). У v3 відмова —
ххх111001 (у v2 була ххх111002).

## WARN — текст push для `expired`

**Де:** `src/services/fopClosure/notification.ts` (`notifyAboutApplicationNotSent`).

**Суть:** дизайн v2 — «Не вдалося отримати результат розгляду. Подайте, будь ласка, нову заяву»,
Confluence v3 ххх111003 — «Заяву не надіслано через недоступність ЄДР…». Шаблон реєструємо за
дизайном (`docs/fopClosure/discrepancies.md`).

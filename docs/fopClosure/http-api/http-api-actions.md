# private-entrepreneur — Action-контракт «Автоматичне закриття ФОП»

Клієнтські `action` послуги **«Автоматичне закриття ФОП»** мікросервісу «Послуги ФОП» (`private-entrepreneur`).
Переходи між екранами клієнт бере з `action` елементів (кнопок / карток / рядків) попередньої відповіді
`DesignSystemResponse`. Ендпоінти — у [`http-api.md`](http-api.md).

**Base URL:** `/api/v1/public-service/fop-closure`

РНОКПП, ПІБ та ідентифікатор користувача в `action` **не передаються** — сервіс бере їх із сесії.

---

## Об'єкт `action`

```json
{
    "type": "string",
    "subtype": "string | null",
    "resource": "string | null"
}
```

| Поле       | Тип    | Обов. | Опис                                                                             |
| ---------- | ------ | ----- | -------------------------------------------------------------------------------- |
| `type`     | string | так   | Тип дії. За ним клієнт обирає, який запит зробити або яку локальну дію виконати. |
| `subtype`  | string | ні    | Варіант дії. У «Закритті ФОП» не використовується (є лише в push).               |
| `resource` | string | ні    | `applicationId` заяви або посилання на PDF.                                      |

Порожні поля не надсилаються.

---

## Зведення

| `type`                              | Екран-джерело                                          | Що робить                 | HTTP                                                  |
| ----------------------------------- | ------------------------------------------------------ | ------------------------- | ----------------------------------------------------- |
| `application_closure_start`         | Онбординг; картки `rejected` / `expired`               | Створити заяву            | `POST /application`                                   |
| `application_closure_contacts`      | Картка `draft`                                         | Відкрити контактні дані   | `GET /application/{id}/contacts`                      |
| `application_closure_save_contacts` | Контактні дані                                         | Зберегти контакти         | `POST /application/{id}/contacts`                     |
| `application_closure_data`          | Картка `signatureAwaiting`                             | Відкрити перевірку даних  | `GET /application/{id}`                               |
| `sign`                              | Перевірте дані та підпишіть                            | Підписати Дія.Підписом    | `POST /application/{id}/signing` → `…/save-signature` |
| `cancel_application_closure`        | Картки `draft` / `signatureAwaiting`; перевірка даних  | Скасувати заяву           | `POST /application/{id}`                              |
| `pdf_application_closure`           | Картки `sending` / `accepted` / `rejected` / `expired` | Відкрити PDF заяви        | локально                                              |
| `pdf_result_application_closure`    | Картка `accepted`                                      | Відкрити PDF виписки ЄДР  | локально                                              |
| `home_FOP_closure`                  | Фінальний екран; «Заяву скасовано»                     | На головний екран послуги | `GET /`                                               |
| `faq`                               | Головний екран                                         | Відкрити FAQ              | локально                                              |
| `back`                              | Будь-який екран                                        | Назад                     | локально                                              |

Кнопки алертів за `processCode` (наприклад, «Так, скасувати» в `115111011`) описані в шаблонах кодів процесингу
платформи, не тут.

---

## 1. `application_closure_start` — Створити заяву

**Коли:** «Розпочати» на онбордингу; «Нова заява» на картках `rejected` / `expired`.

| Параметр | Обов. | Значення                    |
| -------- | ----- | --------------------------- |
| `type`   | так   | `application_closure_start` |

```json
{ "type": "application_closure_start" }
```

**Клієнт викликає:**

```http
POST /api/v1/public-service/fop-closure/application
```

Відповідь `nextStep = application_closure_contacts` → `GET /application/{applicationId}/contacts`.

---

## 2. `application_closure_contacts` — Контактні дані

**Коли:** «Продовжити» на картці «ОЧІКУЄ ЗАВЕРШЕННЯ» (`draft`).

| Параметр   | Обов. | Значення                       |
| ---------- | ----- | ------------------------------ |
| `type`     | так   | `application_closure_contacts` |
| `resource` | так   | `applicationId`                |

```json
{ "type": "application_closure_contacts", "resource": "d0a0868f-8c28-448a-99b6-253aaeafbb5e" }
```

**Клієнт викликає:**

```http
GET /api/v1/public-service/fop-closure/application/{resource}/contacts
```

---

## 3. `application_closure_save_contacts` — Зберегти контакти

**Коли:** «Далі» на екрані «Контактні дані».

| Параметр   | Обов. | Значення                            |
| ---------- | ----- | ----------------------------------- |
| `type`     | так   | `application_closure_save_contacts` |
| `resource` | так   | `applicationId`                     |

```json
{ "type": "application_closure_save_contacts", "resource": "d0a0868f-8c28-448a-99b6-253aaeafbb5e" }
```

**Клієнт викликає** — тіло з полів форми екрана:

```http
POST /api/v1/public-service/fop-closure/application/{resource}/contacts
Content-Type: application/json

{ "phoneNumber": "380501234567", "email": "fop@example.com" }
```

Відповідь `nextStep = application_closure_data` → `GET /application/{applicationId}`.

---

## 4. `application_closure_data` — Перевірте дані та підпишіть

**Коли:** «Перейти до підпису» на картці «ОЧІКУЄ ПІДПИСУ» (`signatureAwaiting`).

| Параметр   | Обов. | Значення                   |
| ---------- | ----- | -------------------------- |
| `type`     | так   | `application_closure_data` |
| `resource` | так   | `applicationId`            |

```json
{ "type": "application_closure_data", "resource": "d0a0868f-8c28-448a-99b6-253aaeafbb5e" }
```

**Клієнт викликає:**

```http
GET /api/v1/public-service/fop-closure/application/{resource}
```

---

## 5. `sign` — Підписати

**Коли:** «Підписати» на екрані «Перевірте дані та підпишіть». `resource` немає — `applicationId` клієнт бере з
поточного екрана (з `action`, яким його відкрив, або з відповіді `POST …/contacts`).

```json
{ "type": "sign" }
```

**Клієнт:**

1. Проходить крок автентифікації схеми `diia-id-signing` (створює Дія.Підпис, якщо його немає) і отримує `processId`.
2. Просить hashes:

    ```http
    POST /api/v1/public-service/fop-closure/application/{applicationId}/signing?processId={processId}&nfc={boolean}
    ```

3. Підписує кожен `fileHash` і надсилає підписи:

    ```http
    POST /api/v1/public-service/fop-closure/application/{applicationId}/save-signature
    ```

4. За відповіддю `nextStep = final_screen` відкриває `GET …/final-screen?code={code}`.

---

## 6. `cancel_application_closure` — Скасувати заяву

**Коли:** «Скасувати заяву» на картках `draft` / `signatureAwaiting` (з `resource`) або на екрані перевірки даних (без
`resource` — `applicationId` з поточного екрана).

| Параметр   | Обов. | Значення                     |
| ---------- | ----- | ---------------------------- |
| `type`     | так   | `cancel_application_closure` |
| `resource` | ні    | `applicationId`              |

```json
{ "type": "cancel_application_closure", "resource": "d0a0868f-8c28-448a-99b6-253aaeafbb5e" }
```

**Клієнт викликає:**

```http
POST /api/v1/public-service/fop-closure/application/{applicationId}
```

Відповідь `processCode = 115111011` — алерт «Скасувати заяву?». «Так, скасувати» → той самий запит з `?force=true`,
відповідь — екран «Заяву скасовано».

---

## 7. `pdf_application_closure` — PDF заяви

**Коли:** тап по рядку «Заява на закриття ФОП» на картках `sending` / `accepted` / `rejected` / `expired`.

| Параметр   | Обов. | Значення                        |
| ---------- | ----- | ------------------------------- |
| `type`     | так   | `pdf_application_closure`       |
| `resource` | так   | Посилання на PDF у File Service |

**Клієнт:** відкриває / шарить PDF за посиланням. Запиту до API послуги немає.

---

## 8. `pdf_result_application_closure` — PDF виписки ЄДР

**Коли:** тап по рядку «Виписка про закриття ФОП» на картці «ГОТОВО» (`accepted`).

| Параметр   | Обов. | Значення                         |
| ---------- | ----- | -------------------------------- |
| `type`     | так   | `pdf_result_application_closure` |
| `resource` | так   | Посилання на PDF у File Service  |

**Клієнт:** відкриває / шарить PDF за посиланням.

---

## 9. `home_FOP_closure` — На головний екран послуги

**Коли:** «Дякую» на фінальному екрані «Надсилаємо заяву», «Зрозуміло» на екрані «Заяву скасовано».

```json
{ "type": "home_FOP_closure" }
```

**Клієнт викликає:**

```http
GET /api/v1/public-service/fop-closure?nfc={boolean}
```

---

## 10. `faq` — Питання та відповіді

**Коли:** права іконка панелі навігації на головному екрані послуги.

**Призначення.** Відкрити FAQ послуги. HTTP не викликається.

| Параметр | Обов. | Значення |
| -------- | ----- | -------- |
| `type`   | так   | `faq`    |

```json
{ "type": "faq" }
```

---

## 11. `back` — Назад

**Коли:** ліва іконка панелі навігації на будь-якому екрані.

**Призначення.** Закрити поточний екран. HTTP не викликається.

| Параметр | Обов. | Значення |
| -------- | ----- | -------- |
| `type`   | так   | `back`   |

```json
{ "type": "back" }
```

---

## Push

`action` у push-сповіщенні:

```json
{ "type": "FOPclosure", "subtype": "home_FOP_closure" }
```

Разом з ним приходить `resourceId` = `applicationId`. **Клієнт викликає:**

```http
GET /api/v1/public-service/fop-closure?nfc={boolean}&id={resourceId}
```

---

## Параметри, яких немає в `action`

Клієнт тримає їх у своєму стані й додає в query / body самостійно.

| Параметр               | Де використовується                                     | Опис                                                   |
| ---------------------- | ------------------------------------------------------- | ------------------------------------------------------ |
| `nfc`                  | `GET /`, `POST …/signing`                               | Пристрій має NFC.                                      |
| `id`                   | `GET /`                                                 | `resourceId` з push.                                   |
| `applicationId`        | `sign`, `cancel_application_closure` на перевірці даних | З `action`, яким відкрито екран, або з відповіді POST. |
| `processId`            | `POST …/signing`                                        | Ідентифікатор кроку автентифікації `diia-id-signing`.  |
| `phoneNumber`, `email` | `POST …/contacts`                                       | Значення полів форми.                                  |
| `signedItems`          | `POST …/save-signature`                                 | Підписи файлів з відповіді `…/signing`.                |
| `code`                 | `GET …/final-screen`                                    | `code` з відповіді `…/save-signature`.                 |
| `force`                | `POST /application/{id}`                                | `true` після підтвердження в алерті `115111011`.       |

---

## Мапінг `action` → HTTP

```
GET  /                                 ← відкриття послуги / home_FOP_closure / push (+ id)
POST /application                      ← application_closure_start
GET  /application/{id}/contacts        ← application_closure_contacts.resource
POST /application/{id}/contacts        ← application_closure_save_contacts.resource + поля форми
GET  /application/{id}                 ← application_closure_data.resource
POST /application/{id}/signing         ← sign (+ processId, nfc)
POST /application/{id}/save-signature  ← sign (підписи)
GET  /application/{id}/final-screen    ← nextStep = final_screen (+ code)
POST /application/{id}                 ← cancel_application_closure (+ force після алерту)
```

# private-entrepreneur — HTTP API «Автоматичне закриття ФОП»

Клієнтський HTTP API послуги **«Автоматичне закриття ФОП»** мікросервісу «Послуги ФОП» (`private-entrepreneur`).
ФОП на спрощеній системі (групи 1–3) закриває підприємницьку діяльність: сервіс перевіряє стан ФОП в ЄДР,
формує PDF заяви, користувач підписує її Дія.Підписом, і заява у фоні подається до ЄДР. Результат користувач бачить
на головному екрані послуги й отримує push.

**Base URL:** `/api/v1/public-service/fop-closure`

Переходи між екранами (`action`) — у [`http-api-actions.md`](http-api-actions.md). Живі відповіді API для всіх
екранів і станів — у [`../views/`](../views/README.md).

## Авторизація

Усі ендпоінти працюють у користувацькій сесії Дія (`SessionType.User`). РНОКПП (`itn`), ПІБ та ідентифікатор
користувача беруться із сесії — у параметрах запиту **не передаються**. `mobileUid` і заголовки платформи
застосунок передає як завжди.

## Формат відповіді

- **Екран** → `DesignSystemResponse`: BD_UI елементи (`topGroup` / `body` / `centeredBody` / `bottomGroup`).
- **Крок процесу** (`POST` / `PATCH` / `DELETE`) → невеликий JSON: `nextStep` — який екран відкрити далі, і потрібні
  для нього ідентифікатори.
- **`processCode`** — замість екрана чи кроку, коли треба показати алерт. Приходить у тілі `200 OK`:
  `{ "processCode": 115111010 }`. Текст і кнопки алерту застосунок бере з шаблонів кодів процесингу платформи,
  не з нашої відповіді. Повний перелік — у [«Коди процесингу»](#коди-процесингу).
- **Помилки** (`4xx` / `5xx`) — стандартні помилки платформи: невалідні параметри, чужа чи неіснуюча заява
  (`404`), недоступний платформний сервіс.

## Спільні поняття

- **`applicationId`** — UUID заяви. Приходить у відповіді `POST /application` і в `action.resource` карток головного екрана.
- **`nextStep`** — куди йти після кроку процесу: `application_closure_contacts` (контакти), `application_closure_data`
  (перевірка даних), `final_screen` (фінальний екран).
- **`nfc`** — ознака, що пристрій має NFC. Передається лише на головний екран (`GET /`): потрібна, коли схема
  Дія.Підпису вимагає зчитування документа (без неї — заглушка «Відсутній NFC»).
- **Параметри:** `{applicationId}` — у шляху; у `GET` і `DELETE` решта — query; у `POST` і `PATCH` — тіло JSON, крім
  `processId`, який іде в query (як у документації БА).

## Перелік ендпоінтів

| #   | Метод і шлях                                       | Екран / дія                               | gRPC                                 |
| --- | -------------------------------------------------- | ----------------------------------------- | ------------------------------------ |
| 1   | `GET /`                                            | Головний екран (онбординг / картка)       | `GetFopClosureServiceInfo`           |
| 2   | `POST /application`                                | Створити заяву («Розпочати»)              | `CreateFopClosureApplication`        |
| 3   | `GET /application/{applicationId}/contacts`        | Контактні дані                            | `GetFopClosureApplicationContacts`   |
| 4   | `PATCH /application/{applicationId}/contacts`      | Зберегти контакти, сформувати PDF         | `SaveFopClosureApplicationContacts`  |
| 5   | `GET /application/{applicationId}`                 | Перевірте дані та підпишіть               | `GetFopClosureConfirmationScreen`    |
| 6   | `POST /application/{applicationId}/signing`        | Hashes файлів для Дія.Підпису             | `GetFopClosureSignableHashedFiles`   |
| 7   | `POST /application/{applicationId}/save-signature` | Надіслати підпис                          | `SaveFopClosureApplicationSignature` |
| 8   | `GET /application/{applicationId}/final-screen`    | Фінальні екрани (надсилання / скасування) | `GetFopClosureFinalScreen`           |
| 9   | `DELETE /application/{applicationId}`              | Скасувати заяву                           | `CancelFopClosureApplication`        |

Основний шлях: `GET /` → `POST /application` → `GET …/contacts` → `PATCH …/contacts` → `GET /application/{id}` →
`POST …/signing` → підпис у застосунку → `POST …/save-signature` → `GET …/final-screen` → `GET /`.

## Статуси заяви на головному екрані

| Статус                | Що бачить користувач                                | Дії на картці                                             |
| --------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| немає заяви           | онбординг або заглушка «Послуга недоступна»         | «Розпочати»                                               |
| `draft`               | картка «ОЧІКУЄ ЗАВЕРШЕННЯ» (до «Далі» на контактах) | «Продовжити» → контакти, «Скасувати заяву»                |
| `signatureAwaiting`   | картка «ОЧІКУЄ ПІДПИСУ» (PDF уже сформовано)        | «Перейти до підпису» → перевірка даних, «Скасувати заяву» |
| `sending`             | картка «НАДСИЛАЄМО ЗАЯВУ»                           | PDF заяви                                                 |
| `accepted`            | картка «ГОТОВО»                                     | PDF заяви, PDF виписки ЄДР, «До інформації ФОП»           |
| `rejected`            | картка «ВІДХИЛЕНО» з причиною від ЄДР               | PDF заяви, «Нова заява»                                   |
| `expired`             | картка «НЕ НАДІСЛАНО»                               | PDF заяви, «Нова заява»                                   |
| `cancelled`, `closed` | як «немає заяви»                                    | «Розпочати»                                               |

`rejected` / `expired` з `newApplication=true` — як «немає заяви», замість картки. Сама заява лишається й закривається
(`closed`), коли користувач створює нову.

---

# 1. `GET /` — Головний екран

**Екран:** онбординг, заглушка «Послуга недоступна» або картка останньої заяви.

**Коли:** (1) відкриття послуги; (2) перехід із push-сповіщення — тоді з `id`; (3) `action` `home_fop_closure`
(з `subtype = newApplication` — з `newApplication=true`).

**Призначення.** Повертає картку останньої заяви користувача. Якщо картки немає (заяви немає, вона `cancelled` /
`closed` або `newApplication=true` для `rejected` / `expired`), перевіряє доступність послуги (РНОКПП, документ, що
посвідчує особу, Дія.Підпис і NFC, стан ФОП в ЄДР) і повертає онбординг, заглушку або алерт.

### Параметри

| Параметр         | Тип             | Обов. | Дефолт  | Опис                                                                                                                                                         |
| ---------------- | --------------- | ----- | ------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `nfc`            | boolean (query) | ні    | `false` | Пристрій має NFC                                                                                                                                             |
| `id`             | string (query)  | ні    | —       | `applicationId` із push. Якщо в користувача вже новіша активна заява — алерт `115111001`                                                                     |
| `newApplication` | boolean (query) | ні    | `false` | Користувач починає нову заяву. Якщо остання заява `rejected` / `expired` — онбординг замість її картки (заява не видаляється). Для інших статусів не впливає |

### Запит

```http
GET /api/v1/public-service/fop-closure?nfc=true
```

З push-сповіщення:

```http
GET /api/v1/public-service/fop-closure?nfc=true&id=d0a0868f-8c28-448a-99b6-253aaeafbb5e
```

### Відповідь

`200 OK` · `DesignSystemResponse` — онбординг, заглушка або картка заяви (таблиця статусів вище).

Замість екрана — `processCode`:

| processCode | Коли                                                           |
| ----------- | -------------------------------------------------------------- |
| `115101001` | Немає верифікованого РНОКПП                                    |
| `115101003` | ЄДР недоступний; або `accepted` без виписки, яку ЄДР не віддає |
| `115101004` | ФОП не знайдено в ЄДР                                          |
| `115101005` | Демографічний реєстр недоступний                               |
| `115111001` | Push зі старим `id`, а остання заява користувача — новіша      |

Заглушки (екран, не processCode): ФОП уже закрито, немає документа, що посвідчує особу, потрібен NFC.

Порядок перевірок: РНОКПП → документ, що посвідчує особу → NFC → ЄДР.

### Наступні дії

«Розпочати» (`application_closure_start`) → створити заяву:

```http
POST /api/v1/public-service/fop-closure/application
```

«Продовжити» на картці `draft` (`application_closure_contacts`, `resource` = `applicationId`):

```http
GET /api/v1/public-service/fop-closure/application/{applicationId}/contacts
```

«Перейти до підпису» на картці `signatureAwaiting` (`application_closure_data`, `resource` = `applicationId`):

```http
GET /api/v1/public-service/fop-closure/application/{applicationId}
```

«Скасувати заяву» (`cancel_application_closure`, `resource` = `applicationId`):

```http
DELETE /api/v1/public-service/fop-closure/application/{applicationId}
```

PDF заяви / виписки (`pdf_application_closure` / `pdf_result_application_closure`) — локально: посилання на файл у `action.resource`.

«До інформації ФОП» на картці `accepted` (`fop_details`) — локально: перехід до екрана «Інформація про ФОП».

FAQ у верхній панелі — `action` `faq` з `resource = fopClosure`.

«Нова заява» на картках `rejected` / `expired` — `action` `home_fop_closure` з `subtype = newApplication`: застосунок
повторно запитує головний екран з `newApplication=true` і отримує онбординг (або заглушку чи алерт, як без заяви),
а далі користувач тисне «Розпочати».

---

# 2. `POST /application` — Створити заяву

**Екран:** онбординг → «Розпочати».

**Коли:** тап «Розпочати» (`application_closure_start`) на онбордингу (зокрема після «Нова заява» на картках `rejected` / `expired`).

**Призначення.** Повторно перевіряє ФОП в ЄДР (чи можлива реєстраційна дія) і створює заяву в статусі `draft`.
Запит ідемпотентний для користувача: паралельні виклики серіалізуються.

Порядок перевірок: активна заява (`115111002`) → РНОКПП → документ, що посвідчує особу → ЄДР.
Якщо остання заява `rejected` / `expired`, перед створенням нової сервер переводить її в `closed`
(`closed_rejected` / `closed_expired`) і видаляє її файли та дані.

### Тіло

Порожнє.

### Запит

```http
POST /api/v1/public-service/fop-closure/application
```

### Відповідь

`200 OK`

```json
{
    "nextStep": "application_closure_contacts",
    "applicationId": "d0a0868f-8c28-448a-99b6-253aaeafbb5e"
}
```

Замість кроку — `{ "processCode": … }`:

| processCode               | Коли                                                                                                |
| ------------------------- | --------------------------------------------------------------------------------------------------- |
| `115101001`               | Немає верифікованого РНОКПП                                                                         |
| `115101003`               | ЄДР недоступний, відповів без `rfId` і без помилок або з невідомим кодом помилки                    |
| `115101005`               | Демографічний реєстр недоступний                                                                    |
| `115101007`               | Немає документа, що посвідчує особу                                                                 |
| `115111002`               | Остання заява ще `draft` / `signatureAwaiting` / `sending` / `accepted`                             |
| `115111003` – `115111009` | ЄДР відмовив у реєстраційній дії (коди ЄДР 10000–10006, див. [«Коди процесингу»](#коди-процесингу)) |

Якщо ЄДР повернув кілька помилок, сервер бере помилку з найвищим `level` (ERROR → WARNING → INFO), а серед однакових — першу.

### Наступні дії

```http
GET /api/v1/public-service/fop-closure/application/{applicationId}/contacts
```

---

# 3. `GET /application/{applicationId}/contacts` — Контактні дані

**Екран:** «Контактні дані».

**Коли:** після `POST /application` або «Продовжити» на картці `draft`.

**Призначення.** Поля телефону й email. Префіл: збережені в заяві контакти, а якщо їх ще немає — із сесії.

### Параметри

| Параметр        | Тип           | Обов. | Опис       |
| --------------- | ------------- | ----- | ---------- |
| `applicationId` | string (path) | так   | UUID заяви |

### Запит

```http
GET /api/v1/public-service/fop-closure/application/d0a0868f-8c28-448a-99b6-253aaeafbb5e/contacts
```

### Відповідь

`200 OK` · `DesignSystemResponse`. Якщо заява вже не `draft` — `{ "processCode": 115111010 }`: після «Далі» контакти
змінити не можна.

### Наступні дії

«Далі» (`application_closure_save_contacts`, `resource` = `applicationId`) — значення полів форми:

```http
PATCH /api/v1/public-service/fop-closure/application/{applicationId}/contacts
```

---

# 4. `PATCH /application/{applicationId}/contacts` — Зберегти контакти

**Екран:** «Контактні дані» → «Далі».

**Призначення.** Зберігає контакти, формує PDF заяви й переводить заяву `draft → signatureAwaiting`. Заява не повертається
в попередній статус, тож повторний виклик дає `115111010`.

### Заголовки

```http
Content-Type: application/json
```

### Тіло

| Поле    | Тип    | Обов. | Опис                                                                                            |
| ------- | ------ | ----- | ----------------------------------------------------------------------------------------------- |
| `phone` | string | так   | Телефон, формат `380XXXXXXXXX` без «+» (український мобільний). Зберігається як `+380XXXXXXXXX` |
| `email` | string | так   | Email                                                                                           |

### Запит

```json
{
    "phone": "380501234567",
    "email": "fop@example.com"
}
```

### Відповідь

`200 OK`

```json
{
    "nextStep": "application_closure_data"
}
```

Якщо заява вже не `draft` — `{ "processCode": 115111010 }`.

### Наступні дії

```http
GET /api/v1/public-service/fop-closure/application/{applicationId}
```

---

# 5. `GET /application/{applicationId}` — Перевірте дані та підпишіть

**Екран:** «Перевірте дані та підпишіть».

**Коли:** після `PATCH …/contacts` або «Перейти до підпису» на картці `signatureAwaiting`.

**Призначення.** Дані заяви (ПІБ, РНОКПП, контакти) і кнопка «Підписати».

### Параметри

| Параметр        | Тип           | Обов. | Опис       |
| --------------- | ------------- | ----- | ---------- |
| `applicationId` | string (path) | так   | UUID заяви |

### Запит

```http
GET /api/v1/public-service/fop-closure/application/d0a0868f-8c28-448a-99b6-253aaeafbb5e
```

### Відповідь

`200 OK` · `DesignSystemResponse`.

Перед екраном сервер перевіряє: статус → РНОКПП → документ, що посвідчує особу → можливість
реєстраційної дії в ЄДР (`check-subject-auto-stop` за РНОКПП із заяви). NFC тут не перевіряється і не передається.
Свіжий `rfId` з відповіді ЄДР сервер зберігає в заяві — з ним заява піде на подачу.
Замість екрана — `processCode`:

| processCode               | Коли                                                                             |
| ------------------------- | -------------------------------------------------------------------------------- |
| `115101001`               | Немає верифікованого РНОКПП                                                      |
| `115101003`               | ЄДР недоступний, відповів без `rfId` і без помилок або з невідомим кодом помилки |
| `115101005`               | Демографічний реєстр недоступний                                                 |
| `115101007`               | Немає документа, що посвідчує особу                                              |
| `115111003` – `115111009` | ЄДР відмовив у реєстраційній дії (коди ЄДР 10000–10006)                          |
| `115111010`               | Заява вже не `signatureAwaiting`                                                 |

Кілька помилок ЄДР — як у п. 2: найвищий `level`, серед однакових перша.

Якщо заяву скасували, поки сервер чекав на ЄДР, — теж `115111010`.

### Наступні дії

«Підписати» (`sign`) — застосунок проходить крок автентифікації схеми `diia-id-signing`, отримує `processId` і просить hashes:

```http
POST /api/v1/public-service/fop-closure/application/{applicationId}/signing?processId={processId}
```

«Скасувати заяву» (`cancel_application_closure`):

```http
DELETE /api/v1/public-service/fop-closure/application/{applicationId}
```

---

# 6. `POST /application/{applicationId}/signing` — Hashes для підпису

**Коли:** після успішного кроку автентифікації Дія.Підпису (`sign`).

**Призначення.** Перевіряє крок автентифікації, що заява належить користувачу і має статус `signatureAwaiting`, та повертає
hashes двох файлів заяви: PDF і JSON із даними. РНОКПП, документ, NFC і ЄДР тут не перевіряються: це роблять головний
екран, «Розпочати» та екран перевірки даних.

### Параметри

| Параметр        | Тип            | Обов. | Опис                                        |
| --------------- | -------------- | ----- | ------------------------------------------- |
| `applicationId` | string (path)  | так   | UUID заяви                                  |
| `processId`     | string (query) | так   | Ідентифікатор кроку схеми `diia-id-signing` |

### Запит

```http
POST /api/v1/public-service/fop-closure/application/d0a0868f-8c28-448a-99b6-253aaeafbb5e/signing?processId=7d1c…
```

### Відповідь

`200 OK`

```json
{
    "hashedFiles": [
        {
            "fileName": "fop-closure-application-d0a0868f-8c28-448a-99b6-253aaeafbb5e.pdf",
            "fileHash": "0jUDPf6evLOTtCNIlPirzZQ2g3RGd0KGfkSiSluvcNo="
        },
        {
            "fileName": "fop-closure-application-d0a0868f-8c28-448a-99b6-253aaeafbb5e.json",
            "fileHash": "zK6LNeVow0chqSkFdSxpsxJmv/BU+voDS1OkHGeJPjI="
        }
    ],
    "signAlgo": "DSTU4145_DSTU7564"
}
```

Якщо заява вже не `signatureAwaiting` — `{ "processCode": 115111010, "hashedFiles": [] }`. Чужа або неіснуюча заява — `404`.

### Наступні дії

Застосунок підписує кожен `fileHash` Дія.Підписом і надсилає підписи:

```http
POST /api/v1/public-service/fop-closure/application/{applicationId}/save-signature
```

---

# 7. `POST /application/{applicationId}/save-signature` — Надіслати підпис

**Коли:** застосунок підписав усі hashes.

**Призначення.** Перевіряє підписи, переводить заяву `signatureAwaiting → sending` і запускає фонову подачу до ЄДР. Подача не
блокує відповідь; результат — на головному екрані й у push.

### Заголовки

```http
Content-Type: application/json
```

### Тіло

| Поле                      | Тип    | Обов. | Опис                                              |
| ------------------------- | ------ | ----- | ------------------------------------------------- |
| `signedItems`             | array  | так   | По одному елементу на кожен файл із `hashedFiles` |
| `signedItems[].name`      | string | так   | `fileName` з відповіді `…/signing`                |
| `signedItems[].signature` | string | так   | Підпис, base64                                    |

### Запит

```json
{
    "signedItems": [
        { "name": "fop-closure-application-d0a0868f-8c28-448a-99b6-253aaeafbb5e.pdf", "signature": "MIIG…" },
        { "name": "fop-closure-application-d0a0868f-8c28-448a-99b6-253aaeafbb5e.json", "signature": "MIIG…" }
    ]
}
```

### Відповідь

`200 OK`

```json
{
    "nextStep": "final_screen",
    "code": "fopClosureSuccess"
}
```

Повторний виклик, коли заява вже подана (`sending` і далі), повертає ту саму відповідь. Якщо заява `draft` /
`cancelled` або hashes для неї ще не запитували — `{ "processCode": 115111010 }`. Невідповідність підписів файлам —
`400`. Чужа або неіснуюча заява — `404`.

### Наступні дії

```http
GET /api/v1/public-service/fop-closure/application/{applicationId}/final-screen?code=fopClosureSuccess
```

---

# 8. `GET /application/{applicationId}/final-screen` — Фінальний екран

**Екран:** «Надсилаємо заяву» (`code=fopClosureSuccess`) або «Заяву скасовано» (`code=fopClosureCancelled`).

**Коли:** після `POST …/save-signature` або `DELETE …?force=true` (скасування) з `nextStep = final_screen`.

### Параметри

| Параметр        | Тип            | Обов. | Опис                                                              |
| --------------- | -------------- | ----- | ----------------------------------------------------------------- |
| `applicationId` | string (path)  | так   | UUID заяви                                                        |
| `code`          | string (query) | так   | `code` з відповіді: `fopClosureSuccess` або `fopClosureCancelled` |

### Запит

```http
GET /api/v1/public-service/fop-closure/application/d0a0868f-8c28-448a-99b6-253aaeafbb5e/final-screen?code=fopClosureSuccess
```

### Відповідь

`200 OK` · `DesignSystemResponse`.

Сервер спершу перевіряє, що заява належить користувачу. Чужа або неіснуюча заява — `404`. Статус заяви
не перевіряється: екран обирається лише за `code`.

### Наступні дії

«Дякую» / «Зрозуміло» (`home_fop_closure`) → `GET /`.

---

# 9. `DELETE /application/{applicationId}` — Скасувати заяву

**Коли:** «Скасувати заяву» (`cancel_application_closure`) на картці `draft` / `signatureAwaiting` або на екрані перевірки даних.

**Призначення.** Двоетапне скасування: без `force` — алерт-підтвердження; з `force=true` — заява переходить у
`cancelled`, застосунок відкриває фінальний екран «Заяву скасовано».

### Параметри

| Параметр        | Тип             | Обов. | Дефолт  | Опис                                 |
| --------------- | --------------- | ----- | ------- | ------------------------------------ |
| `applicationId` | string (path)   | так   | —       | UUID заяви                           |
| `force`         | boolean (query) | ні    | `false` | `true` — скасувати без підтвердження |

### Запит

Перший тап:

```http
DELETE /api/v1/public-service/fop-closure/application/d0a0868f-8c28-448a-99b6-253aaeafbb5e
```

Після «Так, скасувати» в алерті:

```http
DELETE /api/v1/public-service/fop-closure/application/d0a0868f-8c28-448a-99b6-253aaeafbb5e?force=true
```

### Відповідь

| Запит        | Відповідь                                                                       |
| ------------ | ------------------------------------------------------------------------------- |
| без `force`  | `{ "processCode": 115111011 }` — алерт «Скасувати заяву?»                       |
| `force=true` | `{ "nextStep": "final_screen", "code": "fopClosureCancelled" }`                 |
| будь-який    | `{ "processCode": 115111010 }`, якщо заява вже не `draft` / `signatureAwaiting` |

### Наступні дії

```http
GET /api/v1/public-service/fop-closure/application/{applicationId}/final-screen?code=fopClosureCancelled
```

На фінальному екрані «Зрозуміло» (`home_fop_closure`) → `GET /` (онбординг).

---

## Коди процесингу

Текст і кнопки алертів — у шаблонах кодів процесингу платформи.

| processCode | Назва алерту                                   | Ендпоінти        |
| ----------- | ---------------------------------------------- | ---------------- |
| `115101001` | Податковий номер не пройшов перевірку          | 1, 2, 5          |
| `115101003` | Реєстр недоступний                             | 1, 2, 5          |
| `115101004` | Дані не знайдено (ФОП немає в ЄДР)             | 1                |
| `115101005` | Реєстр недоступний (Демографічний реєстр)      | 1, 2, 5          |
| `115101007` | Послуга недоступна — немає документа           | 2, 5             |
| `115111001` | Ви вже подали нову заяву                       | 1                |
| `115111002` | Заяву вже подано                               | 2                |
| `115111003` | Не знайдений суб'єкт (ЄДР 10000)               | 2, 5             |
| `115111004` | Знайдено 2 суб'єктів (ЄДР 10001)               | 2, 5             |
| `115111005` | Суб'єкт не у стані «Зареєстровано» (ЄДР 10002) | 2, 5             |
| `115111006` | Незавершені дії щодо суб'єкта (ЄДР 10003)      | 2, 5             |
| `115111007` | Незавершена передача справи (ЄДР 10004)        | 2, 5             |
| `115111008` | Активні заборони реєстраційних дій (ЄДР 10005) | 2, 5             |
| `115111009` | Операцію заборонено (ЄДР 10006)                | 2, 5             |
| `115111010` | Статус заяви було змінено                      | 3, 4, 5, 6, 7, 9 |
| `115111011` | Скасувати заяву?                               | 9                |

## Push-сповіщення

Сервіс надсилає push при зміні статусу заяви. `action` push: `type = fopClosure`, `subtype = homeFopClosure`,
`resourceId` = `applicationId` (крім `183111004` — без `resourceId`). Тап по push → `GET /?id={applicationId}`
(для `183111004` — `GET /`).

| Шаблон      | Коли                                                           |
| ----------- | -------------------------------------------------------------- |
| `183111001` | Заяву відхилено (`rejected`)                                   |
| `183111002` | Заяву прийнято (`accepted`)                                    |
| `183111003` | Заяву не надіслано (`expired` / `sending_failed`)              |
| `183111004` | Заяву скасовано системою (чернетку не завершено вчасно)        |
| `183111005` | Результат подачі невідомий (`expired` / `sending_unconfirmed`) |

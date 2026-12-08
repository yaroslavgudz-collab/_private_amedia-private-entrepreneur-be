# private-entrepreneur — HTTP API

Клієнтський HTTP API мікросервісу **«Послуги ФОП»** (`private-entrepreneur`). Один сервіс обслуговує кілька
публічних послуг модуля «Інформація ФОП»; кожна має власний Base URL і свої доки в `docs/<послуга>/http-api/`. Тут — «Автоматичне закриття ФОП»:

| Послуга                                               | Base URL                             | Код послуги  |
| ----------------------------------------------------- | ------------------------------------ | ------------ |
| [Автоматичне закриття ФОП](#автоматичне-закриття-фоп) | `/api/v1/public-service/fop-closure` | `fopClosure` |

Переходи між екранами (`action`) — у [`http-api-actions.md`](http-api-actions.md). Живі відповіді API для всіх
екранів і станів — у [`../views/`](../views/README.md).

## Авторизація

Усі ендпоінти працюють у користувацькій сесії Дія (`SessionType.User`). РНОКПП (`itn`), ПІБ та ідентифікатор
користувача беруться із сесії — у параметрах запиту **не передаються**. `mobileUid` і заголовки платформи
застосунок передає як завжди.

## Формат відповіді

- **Екран** → `DesignSystemResponse`: BD_UI елементи (`topGroup` / `body` / `centeredBody` / `bottomGroup`).
- **Крок процесу** (POST) → невеликий JSON: `nextStep` — який екран відкрити далі, і потрібні для нього ідентифікатори.
- **`processCode`** — замість екрана чи кроку, коли треба показати алерт. Приходить у тілі `200 OK`:
  `{ "processCode": 115111010 }`. Текст і кнопки алерту застосунок бере з шаблонів кодів процесингу платформи,
  не з нашої відповіді. Повний перелік — у [«Коди процесингу»](#коди-процесингу).
- **Помилки** (`4xx` / `5xx`) — стандартні помилки платформи: невалідні параметри, чужа чи неіснуюча заява
  (`404`), недоступний платформний сервіс.

## Спільні поняття

- **`applicationId`** — UUID заяви. Приходить у відповіді `POST /application` і в `action.resource` карток головного екрана.
- **`nextStep`** — куди йти після POST: `application_closure_contacts` (контакти), `application_closure_data`
  (перевірка даних), `final_screen` (фінальний екран).
- **`nfc`** — ознака, що пристрій має NFC. Потрібна, коли схема Дія.Підпису вимагає зчитування документа (без
  неї — заглушка або processCode «Відсутній NFC»).
- **Параметри:** `{applicationId}` — у шляху; у `GET` решта — query; у `POST` — тіло JSON, крім `processId`,
  `nfc` і `force`, які йдуть у query (як у документації БА).

---

# Автоматичне закриття ФОП

**Base URL:** `/api/v1/public-service/fop-closure`

ФОП на спрощеній системі (групи 1–3) закриває підприємницьку діяльність: сервіс перевіряє стан ФОП в ЄДР,
формує PDF заяви, користувач підписує її Дія.Підписом, і заява у фоні подається до ЄДР. Результат користувач бачить
на головному екрані послуги й отримує push.

## Перелік ендпоінтів

| #   | Метод і шлях                                       | Екран / дія                         | gRPC                                 |
| --- | -------------------------------------------------- | ----------------------------------- | ------------------------------------ |
| 1   | `GET /`                                            | Головний екран (онбординг / картка) | `GetFopClosureServiceInfo`           |
| 2   | `POST /application`                                | Створити заяву («Розпочати»)        | `CreateFopClosureApplication`        |
| 3   | `GET /application/{applicationId}/contacts`        | Контактні дані                      | `GetFopClosureApplicationContacts`   |
| 4   | `POST /application/{applicationId}/contacts`       | Зберегти контакти, сформувати PDF   | `SaveFopClosureApplicationContacts`  |
| 5   | `GET /application/{applicationId}`                 | Перевірте дані та підпишіть         | `GetFopClosureConfirmationScreen`    |
| 6   | `POST /application/{applicationId}/signing`        | Hashes файлів для Дія.Підпису       | `GetFopClosureSignableHashedFiles`   |
| 7   | `POST /application/{applicationId}/save-signature` | Надіслати підпис                    | `SaveFopClosureApplicationSignature` |
| 8   | `GET /application/{applicationId}/final-screen`    | Фінальний екран «Надсилаємо заяву»  | `GetFopClosureFinalScreen`           |
| 9   | `POST /application/{applicationId}`                | Скасувати заяву                     | `CancelFopClosureApplication`        |

Основний шлях: `GET /` → `POST /application` → `GET …/contacts` → `POST …/contacts` → `GET /application/{id}` →
`POST …/signing` → підпис у застосунку → `POST …/save-signature` → `GET …/final-screen` → `GET /`.

## Статуси заяви на головному екрані

| Статус                | Що бачить користувач                                | Дії на картці                                             |
| --------------------- | --------------------------------------------------- | --------------------------------------------------------- |
| немає заяви           | онбординг або заглушка «Послуга недоступна»         | «Розпочати»                                               |
| `draft`               | картка «ОЧІКУЄ ЗАВЕРШЕННЯ» (до «Далі» на контактах) | «Продовжити» → контакти, «Скасувати заяву»                |
| `signatureAwaiting`   | картка «ОЧІКУЄ ПІДПИСУ» (PDF уже сформовано)        | «Перейти до підпису» → перевірка даних, «Скасувати заяву» |
| `sending`             | картка «НАДСИЛАЄМО ЗАЯВУ»                           | PDF заяви                                                 |
| `accepted`            | картка «ГОТОВО»                                     | PDF заяви, PDF виписки ЄДР                                |
| `rejected`            | картка «ВІДХИЛЕНО» з причиною від ЄДР               | PDF заяви, «Нова заява»                                   |
| `expired`             | картка «НЕ НАДІСЛАНО»                               | PDF заяви, «Нова заява»                                   |
| `cancelled`, `closed` | як «немає заяви» — онбординг                        | «Розпочати»                                               |

---

# 1. `GET /` — Головний екран

**Екран:** онбординг, заглушка «Послуга недоступна» або картка останньої заяви.

**Коли:** (1) відкриття послуги; (2) перехід із push-сповіщення — тоді з `id`; (3) `action` `home_FOP_closure`.

**Призначення.** Перевіряє доступність послуги (РНОКПП, стан ФОП в ЄДР, документ, Дія.Підпис і NFC) і повертає
екран за станом останньої заяви користувача.

### Параметри

| Параметр | Тип             | Обов. | Дефолт  | Опис                                                                                     |
| -------- | --------------- | ----- | ------- | ---------------------------------------------------------------------------------------- |
| `nfc`    | boolean (query) | ні    | `false` | Пристрій має NFC                                                                         |
| `id`     | string (query)  | ні    | —       | `applicationId` із push. Якщо в користувача вже новіша активна заява — алерт `115111001` |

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
| `115111001` | Push зі старим `id`, а остання заява користувача — новіша      |

Заглушки (екран, не processCode): ФОП уже закрито, немає документа, що посвідчує особу, потрібен NFC.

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
POST /api/v1/public-service/fop-closure/application/{applicationId}
```

PDF заяви / виписки (`pdf_application_closure` / `pdf_result_application_closure`) — локально: посилання на файл у `action.resource`.

---

# 2. `POST /application` — Створити заяву

**Екран:** онбординг → «Розпочати».

**Коли:** тап «Розпочати» (`application_closure_start`) — на онбордингу або на картках `rejected` / `expired`.

**Призначення.** Повторно перевіряє ФОП в ЄДР (чи можлива реєстраційна дія) і створює заяву в статусі `draft`.
Запит ідемпотентний для користувача: паралельні виклики серіалізуються.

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
| `115101003`               | ЄДР недоступний                                                                                     |
| `115101004`               | ФОП не знайдено в ЄДР                                                                               |
| `115111002`               | Остання заява ще `draft` / `signatureAwaiting` / `sending` / `accepted`                             |
| `115111003` – `115111009` | ЄДР відмовив у реєстраційній дії (коди ЄДР 10000–10006, див. [«Коди процесингу»](#коди-процесингу)) |

### Наступні дії

```http
GET /api/v1/public-service/fop-closure/application/{applicationId}/contacts
```

---

# 3. `GET /application/{applicationId}/contacts` — Контактні дані

**Екран:** «Контактні дані».

**Коли:** після `POST /application` або «Продовжити» на картці `draft`; також «Назад» з екрана перевірки даних.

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

`200 OK` · `DesignSystemResponse`. Якщо заява вже не `draft` / `signatureAwaiting` — `{ "processCode": 115111010 }`.

### Наступні дії

«Далі» (`application_closure_save_contacts`, `resource` = `applicationId`) — значення полів форми:

```http
POST /api/v1/public-service/fop-closure/application/{applicationId}/contacts
```

---

# 4. `POST /application/{applicationId}/contacts` — Зберегти контакти

**Екран:** «Контактні дані» → «Далі».

**Призначення.** Зберігає контакти, формує PDF заяви й переводить заяву в `signatureAwaiting`. Повторний виклик (повернення
назад і зміна контактів) перегенеровує PDF.

### Заголовки

```http
Content-Type: application/json
```

### Тіло

| Поле          | Тип    | Обов. | Опис                           |
| ------------- | ------ | ----- | ------------------------------ |
| `phoneNumber` | string | так   | Телефон, формат `380XXXXXXXXX` |
| `email`       | string | так   | Email                          |

### Запит

```json
{
    "phoneNumber": "380501234567",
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

Якщо заява вже не `draft` / `signatureAwaiting` — `{ "processCode": 115111010 }`.

### Наступні дії

```http
GET /api/v1/public-service/fop-closure/application/{applicationId}
```

---

# 5. `GET /application/{applicationId}` — Перевірте дані та підпишіть

**Екран:** «Перевірте дані та підпишіть».

**Коли:** після `POST …/contacts` або «Перейти до підпису» на картці `signatureAwaiting`.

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

`200 OK` · `DesignSystemResponse`. Якщо заява вже не `signatureAwaiting` — `{ "processCode": 115111010 }`.

### Наступні дії

«Підписати» (`sign`) — застосунок проходить крок автентифікації схеми `diia-id-signing`, отримує `processId` і просить hashes:

```http
POST /api/v1/public-service/fop-closure/application/{applicationId}/signing?processId={processId}&nfc=true
```

«Скасувати заяву» (`cancel_application_closure`):

```http
POST /api/v1/public-service/fop-closure/application/{applicationId}
```

---

# 6. `POST /application/{applicationId}/signing` — Hashes для підпису

**Коли:** після успішного кроку автентифікації Дія.Підпису (`sign`).

**Призначення.** Перевіряє крок автентифікації, ще раз — обмеження підпису (документ, NFC) і ЄДР, та повертає hashes двох
файлів заяви: PDF і JSON із даними.

### Параметри

| Параметр        | Тип             | Обов. | Дефолт  | Опис                                        |
| --------------- | --------------- | ----- | ------- | ------------------------------------------- |
| `applicationId` | string (path)   | так   | —       | UUID заяви                                  |
| `processId`     | string (query)  | так   | —       | Ідентифікатор кроку схеми `diia-id-signing` |
| `nfc`           | boolean (query) | ні    | `false` | Пристрій має NFC                            |

### Запит

```http
POST /api/v1/public-service/fop-closure/application/d0a0868f-8c28-448a-99b6-253aaeafbb5e/signing?processId=7d1c…&nfc=true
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

Замість hashes — `{ "processCode": … }` (`hashedFiles` порожній):

| processCode               | Коли                                |
| ------------------------- | ----------------------------------- |
| `115101001`               | Немає верифікованого РНОКПП         |
| `115101006`               | Потрібен NFC, а `nfc` не `true`     |
| `115101007`               | Немає документа, що посвідчує особу |
| `115101003` / `115101004` | ЄДР недоступний / ФОП не знайдено   |
| `115111003` – `115111009` | ЄДР відмовив у реєстраційній дії    |
| `115111010`               | Заява вже не `signatureAwaiting`    |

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
    "code": "FOP_closure_success"
}
```

Якщо заява вже не `signatureAwaiting` — `{ "processCode": 115111010 }`. Невідповідність підписів файлам — `400`.

### Наступні дії

```http
GET /api/v1/public-service/fop-closure/application/{applicationId}/final-screen?code=FOP_closure_success
```

---

# 8. `GET /application/{applicationId}/final-screen` — Фінальний екран

**Екран:** «Надсилаємо заяву».

**Коли:** після `POST …/save-signature` з `nextStep = final_screen`.

### Параметри

| Параметр        | Тип            | Обов. | Опис                                      |
| --------------- | -------------- | ----- | ----------------------------------------- |
| `applicationId` | string (path)  | так   | UUID заяви                                |
| `code`          | string (query) | так   | `code` з відповіді: `FOP_closure_success` |

### Запит

```http
GET /api/v1/public-service/fop-closure/application/d0a0868f-8c28-448a-99b6-253aaeafbb5e/final-screen?code=FOP_closure_success
```

### Відповідь

`200 OK` · `DesignSystemResponse`.

### Наступні дії

«Дякую» (`home_FOP_closure`) → `GET /`.

---

# 9. `POST /application/{applicationId}` — Скасувати заяву

**Коли:** «Скасувати заяву» (`cancel_application_closure`) на картці `draft` / `signatureAwaiting` або на екрані перевірки даних.

**Призначення.** Двоетапне скасування: без `force` — алерт-підтвердження; з `force=true` — заява переходить у
`cancelled`, повертається екран «Заяву скасовано».

### Параметри

| Параметр        | Тип             | Обов. | Дефолт  | Опис                                 |
| --------------- | --------------- | ----- | ------- | ------------------------------------ |
| `applicationId` | string (path)   | так   | —       | UUID заяви                           |
| `force`         | boolean (query) | ні    | `false` | `true` — скасувати без підтвердження |

### Запит

Перший тап:

```http
POST /api/v1/public-service/fop-closure/application/d0a0868f-8c28-448a-99b6-253aaeafbb5e
```

Після «Так, скасувати» в алерті:

```http
POST /api/v1/public-service/fop-closure/application/d0a0868f-8c28-448a-99b6-253aaeafbb5e?force=true
```

### Відповідь

| Запит        | Відповідь                                                                       |
| ------------ | ------------------------------------------------------------------------------- |
| без `force`  | `{ "processCode": 115111011 }` — алерт «Скасувати заяву?»                       |
| `force=true` | `200 OK` · `DesignSystemResponse` — «Заяву скасовано»                           |
| будь-який    | `{ "processCode": 115111010 }`, якщо заява вже не `draft` / `signatureAwaiting` |

### Наступні дії

«Зрозуміло» (`home_FOP_closure`) → `GET /` (онбординг).

---

## Коди процесингу

Текст і кнопки алертів — у шаблонах кодів процесингу платформи.

| processCode | Назва алерту                                   | Ендпоінти        |
| ----------- | ---------------------------------------------- | ---------------- |
| `115101001` | Податковий номер не пройшов перевірку          | 1, 6             |
| `115101003` | Реєстр недоступний                             | 1, 2, 6          |
| `115101004` | Дані не знайдено (ФОП немає в ЄДР)             | 1, 2, 6          |
| `115101006` | Послуга недоступна — потрібен NFC              | 6                |
| `115101007` | Послуга недоступна — немає документа           | 6                |
| `115111001` | Ви вже подали нову заяву                       | 1                |
| `115111002` | Заяву вже подано                               | 2                |
| `115111003` | Не знайдений суб'єкт (ЄДР 10000)               | 2, 6             |
| `115111004` | Знайдено 2 суб'єктів (ЄДР 10001)               | 2, 6             |
| `115111005` | Суб'єкт не у стані «Зареєстровано» (ЄДР 10002) | 2, 6             |
| `115111006` | Незавершені дії щодо суб'єкта (ЄДР 10003)      | 2, 6             |
| `115111007` | Незавершена передача справи (ЄДР 10004)        | 2, 6             |
| `115111008` | Активні заборони реєстраційних дій (ЄДР 10005) | 2, 6             |
| `115111009` | Операцію заборонено (ЄДР 10006)                | 2, 6             |
| `115111010` | Статус заяви було змінено                      | 3, 4, 5, 6, 7, 9 |
| `115111011` | Скасувати заяву?                               | 9                |

## Push-сповіщення

Сервіс надсилає push при зміні статусу заяви. `action` push: `type = FOPclosure`, `subtype = home_FOP_closure`,
`resourceId` = `applicationId`. Тап по push → `GET /?id={applicationId}`.

| Шаблон      | Коли                                                           |
| ----------- | -------------------------------------------------------------- |
| `183111001` | Заяву відхилено (`rejected`)                                   |
| `183111002` | Заяву прийнято (`accepted`)                                    |
| `183111003` | Заяву не надіслано (`expired` / `sending_failed`)              |
| `183111004` | Заяву скасовано системою (чернетку не завершено вчасно)        |
| `183111005` | Результат подачі невідомий (`expired` / `sending_unconfirmed`) |

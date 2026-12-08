# Відхилення від документації

Реєстр місць, де фактична реалізація свідомо відрізняється від того, що буквально каже
SDD/Component/Sequence — з причиною й обґрунтуванням, щоб було наглядно видно, що це
свідоме рішення, а не розбіжність з недогляду.

Це окремо від:

- `docs/fopClosure/discrepancies.md` — суперечності **між джерелами** (документи одне одному
  суперечать чи виглядають неоднозначно), з рішенням, яке джерело правильне;
- `docs/fopClosure/notes.md` — точкові `WARN`/`TODO`/`BA`-позначки в самому коді.

Тут — саме випадки "документація каже X, ми зробили Y, і ось чому це нормально".

---

> 12.11.2026 SDD/Component/Sequence оновлено під Confluence v2. Відхилення, які були тут
> (статусна модель із `cancelled` і без `closed`, partial unique по `draft` / `sending` / `sent`,
> `EncryptedStorage` замість окремої колекції, необов'язкові `applicationFileId` / `dataId` і поле
> `rejectionReason`), тепер є в самих документах, тому з реєстру прибрані.

> 03.12.2026 (доки v30): прибрано відхилення, які тепер описані в самих документах: коди процесингу
> (Confluence v5 дав номери, збої сервісів Дії і невалідний підпис — помилка без processCode), відкат нової
> чернетки, якщо workflow не стартував (Sequence §4.2), повторний SaveApplicationSignature у `sending`
> (Sequence §4.7), лок заяви з очікуванням (Component), статус `signatureAwaiting` і PDF на «Далі»
> (статусна модель, BR-07), видалення завершених записів через 5 років (Component §9), зашифровані дані
> після результату — 31 день (Component §10.1). Розбіжності з Confluence v5 — у `docs/fopClosure/discrepancies.md`.

## Резервне видалення зашифрованих даних — на добу пізніше за `expiresAt` (Component §10.1, §10.3)

**Де:** `src/models/encryptedStorage.ts`, `src/configs/config.ts`
(`fopClosure.application.applicationDataTtlMs`, `resultDataTtlMs`).

**Що каже документація:** `expiresAt` — 72 години з моменту створення (`FOP_CLOSURE_APPLICATION_DATA_TTL`,
доки v22; було 48), після результату — 31 день; TTL-індекс `{ expiresAt: 1 }`.

**Що зробили:** `expiresAt` — 72 години (31 день після результату), але TTL-індекс бібліотеки `@diia-inhouse/db`
додає до `expiresAt` ще добу, тож фактичне резервне видалення — не раніше ніж через 96 годин (32 дні після
результату).

**Чому:** індекс належить бібліотеці, так само в `_private_veteran-registry-be` і
`amedia-construction-notice-be`. Штатно дані видаляє `closed` або сервіс при скасуванні. Що прострочений
запис не читається як валідний — перевіряємо в рев'ю (`_private_amedia-fop-closure-be/docs/code-review.md`, §11).

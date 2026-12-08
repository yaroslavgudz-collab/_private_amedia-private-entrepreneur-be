# Автоматичне закриття ФОП — документація послуги

Послугу перенесено 1:1 з `_private_amedia-fop-closure-be` (08.12.2026). Логіка, статуси, коди процесингу,
змінні оточення `FOP_CLOSURE_*`, ідентифікатори workflow (`fop-closure-<applicationId>`) і розкладу
(`fop-closure-applications-ttl-schedule-task`) не змінились.

| Файл                                                             | Що тут                                          |
| ---------------------------------------------------------------- | ----------------------------------------------- |
| [`../http-api.md`](../http-api.md)                               | HTTP API для фронтів                            |
| [`../http-api-actions.md`](../http-api-actions.md)               | `action` між екранами                           |
| [`views/`](views/README.md)                                      | Живі JSON усіх екранів і станів + PDF заяви     |
| [`e2e.md`](e2e.md)                                               | E2E-прогін на цьому репо                        |
| [`ba-questions.md`](ba-questions.md)                             | Питання до ПМ / БА / ЄДР і робочі рішення       |
| [`discrepancies.md`](discrepancies.md)                           | Суперечності між нашими джерелами               |
| [`deviations.md`](deviations.md)                                 | Свідомі відхилення коду від доків               |
| [`notes.md`](notes.md)                                           | WARN / TODO / BA у коді                         |
| [`sdd-sequence-component-upt.md`](sdd-sequence-component-upt.md) | Що перенести в SDD / Component / Sequence       |
| [`docs-refactoring.md`](docs-refactoring.md)                     | Зауваження рев'юера до тех-артефактів і рішення |

Документи, які лишились лише в `_private_amedia-fop-closure-be/docs/` (посилання на них ведуть туди):
`plan.md`, `code-review.md`, `code-docs-refactoring.md`, `ba-questions-v5.md`, `confluence-v6.md`.

## Що змінилось при перенесенні

Один gRPC-сервіс `PrivateEntrepreneurServicePublic` обслуговує всі послуги репо, тож RPC і proto-повідомлення
отримали префікс послуги. HTTP-шляхи й JSON для застосунку не змінились. У документах вище — старі назви.

| Було (`FopClosurePublic`)  | Стало (`PrivateEntrepreneurServicePublic`) |
| -------------------------- | ------------------------------------------ |
| `GetServiceInfo`           | `GetFopClosureServiceInfo`                 |
| `CreateApplication`        | `CreateFopClosureApplication`              |
| `GetApplicationContacts`   | `GetFopClosureApplicationContacts`         |
| `SaveApplicationContacts`  | `SaveFopClosureApplicationContacts`        |
| `GetConfirmationScreen`    | `GetFopClosureConfirmationScreen`          |
| `GetSignableHashedFiles`   | `GetFopClosureSignableHashedFiles`         |
| `SaveApplicationSignature` | `SaveFopClosureApplicationSignature`       |
| `GetFinalScreen`           | `GetFopClosureFinalScreen`                 |
| `CancelApplication`        | `CancelFopClosureApplication`              |

- Proto: повідомлення послуги — `proto/actions/v1/fopClosure/*.proto`, пакет
  `ua.gov.diia.privateentrepreneurservice.fop_closure`; `NextStep` / `Code` / `HashedFile` / `SignedItem` →
  `FopClosureNextStep` / `FopClosureCode` / `FopClosureHashedFile` / `FopClosureSignedItem`.
- Worker: `src/worker/workflows/fopClosure/`, `src/worker/schedules/fopClosure/` (як `weaponPermit` в
  `excerpt-service`).
- Оточення: БД `diia-private-entrepreneur-service`, черга Temporal `PrivateEntrepreneur`, gRPC-порт `5251`.
- Розклад Applications TTL уже існує в Temporal з чергою `FopClosureBe`: `schedules:sync` пропускає наявний
  розклад і чергу не оновлює. При переході оточення зі старого сервісу розклад треба видалити й синхронізувати заново.

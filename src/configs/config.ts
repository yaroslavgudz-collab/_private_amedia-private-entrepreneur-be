import { BaseConfig } from '@diia-inhouse/diia-app'

import { QueueConnectionType, QueueTypes } from '@diia-inhouse/diia-queue'
import { EnvService } from '@diia-inhouse/env'
import { RedisOptions } from '@diia-inhouse/redis'
import { DurationMs, DurationS } from '@diia-inhouse/types'
import { TemporalConfig } from '@diia-inhouse/workflow'

import serviceRulesConfig from '#configs/queue.js'

// oxlint-disable-next-line typescript/explicit-function-return-type
export default async (envService: EnvService, serviceName: string) =>
    ({
        healthCheck: {
            isEnabled: EnvService.getVar('HEALTH_CHECK_IS_ENABLED', 'boolean'),
            port: EnvService.getVar('HEALTH_CHECK_IS_PORT', 'number', 4545),
        },

        metrics: {
            custom: {
                disabled: EnvService.getVar('METRICS_CUSTOM_DISABLED', 'boolean', false),
                port: EnvService.getVar('METRICS_CUSTOM_PORT', 'number', 3030),
                disableDefaultMetrics: EnvService.getVar('METRICS_CUSTOM_DISABLE_DEFAULT_METRICS', 'boolean', false),
                defaultLabels: EnvService.getVar('METRICS_CUSTOM_DEFAULT_LABELS', 'object', {}),
                pushGateway: {
                    isEnabled: EnvService.getVar('METRICS_PUSH_GATEWAY_IS_ENABLED', 'boolean', false),
                    url: EnvService.getVar('METRICS_PUSH_GATEWAY_URL', 'string', null),
                    intervalMs: EnvService.getVar('METRICS_PUSH_GATEWAY_INTERVAL_MS', 'number', null),
                },
                scrapers: [
                    {
                        name: 'temporal',
                        disabled: EnvService.getVar('METRICS_CUSTOM_TEMPORAL_DISABLED', 'boolean', false),
                        port: EnvService.getVar('METRICS_CUSTOM_TEMPORAL_PORT', 'number', 3032),
                    },
                    {
                        name: 'temporal-worker',
                        disabled: EnvService.getVar('METRICS_CUSTOM_WORKER_DISABLED', 'boolean', false),
                        port: EnvService.getVar('METRICS_CUSTOM_WORKER_PORT', 'number', 3033),
                    },
                ],
            },
        },

        grpcServer: {
            isEnabled: EnvService.getVar('GRPC_SERVER_ENABLED', 'boolean', false),
            port: EnvService.getVar('GRPC_SERVER_PORT', 'number', 5000),
            services: EnvService.getVar('GRPC_SERVICES', 'object'),
            isReflectionEnabled: EnvService.getVar('GRPC_REFLECTION_ENABLED', 'boolean', false),
            maxReceiveMessageLength: EnvService.getVar('GRPC_SERVER_MAX_RECEIVE_MESSAGE_LENGTH', 'number', 1024 * 1024 * 4),
        },

        grpc: {
            authServiceAddress: EnvService.getVar('GRPC_AUTH_SERVICE_ADDRESS', 'string'),
            diiaSignatureServiceAddress: EnvService.getVar('GRPC_DIIA_SIGNATURE_SERVICE_ADDRESS', 'string'),
            documentsServiceAddress: EnvService.getVar('GRPC_DOCUMENTS_SERVICE_ADDRESS', 'string'),
            fileServiceAddress: EnvService.getVar('GRPC_FILE_SERVICE_ADDRESS', 'string'),
            supergenServiceAddress: EnvService.getVar('GRPC_SUPERGEN_SERVICE_ADDRESS', 'string'),
            userServiceAddress: EnvService.getVar('GRPC_USER_SERVICE_ADDRESS', 'string'),
        },

        auth: {
            jwk: await envService.getSecret('JWE_SECRET_DATA_JWK'),
        },

        temporal: {
            address: EnvService.getVar('TEMPORAL_ADDRESS', 'string', 'localhost:7233'),
            namespace: EnvService.getVar('TEMPORAL_NAMESPACE', 'string', 'default'),
            taskQueue: EnvService.getVar('TEMPORAL_TASK_QUEUE', 'string', serviceName),
            encryptionEnabled: EnvService.getVar('TEMPORAL_ENCRYPTION_ENABLED', 'boolean', false),
            encryptionKeyId: EnvService.getVar('TEMPORAL_ENCRYPTION_KEY_ID', 'string', null),
            workerInProcess: EnvService.getVar('TEMPORAL_WORKER_IN_PROCESS', 'boolean', true),
        } satisfies TemporalConfig,

        db: {
            database: EnvService.getVar('MONGO_DATABASE', 'string'),
            replicaSet: EnvService.getVar('MONGO_REPLICA_SET', 'string'),
            user: await envService.getSecret('MONGO_USER', { accessor: 'username', nullable: true }),
            password: await envService.getSecret('MONGO_PASSWORD', { accessor: 'password', nullable: true }),
            authSource: EnvService.getVar('MONGO_AUTH_SOURCE', 'string', null),
            port: EnvService.getVar('MONGO_PORT', 'number'),
            replicaSetNodes: EnvService.getVar('MONGO_HOSTS', 'string')
                .split(',')
                .map((replicaHost: string) => ({ replicaHost })),
            readPreference: EnvService.getVar('MONGO_READ_PREFERENCE', 'string'),
            metrics: {
                enabled: EnvService.getVar('MONGO_METRICS_ENABLED', 'boolean'),
            },
        },

        store: {
            readWrite: EnvService.getVar('STORE_READ_WRITE_OPTIONS', 'object') as RedisOptions,
            readOnly: EnvService.getVar('STORE_READ_ONLY_OPTIONS', 'object') as RedisOptions,
        },

        /**
         * TODO: погодити всі значення fopClosure та providers
         */
        fopClosure: {
            publicServiceCode: 'fopClosure',
            application: {
                /** Час життя чернетки ("draft" / "signatureAwaiting") від «Розпочати»; потім таймер workflow скасовує її (cancelled_by_system) */
                draftTtlMs: DurationMs.Hour * EnvService.getVar('FOP_CLOSURE_DRAFT_TTL', 'number', 24),
                /** Резервний час зберігання зашифрованих даних заявки (ПІБ, РНОКПП, контакти, hashes, підпис), рахується від створення чернетки: чернетка до 24 год + подача до 24 год + запас */
                applicationDataTtlMs: DurationMs.Hour * EnvService.getVar('FOP_CLOSURE_APPLICATION_DATA_TTL', 'number', 72),
                /** К-ть днів зберігання даних заяви у EncryptedStorage для картки домашнього екрана, рахується від "accepted" / "rejected" / "expired" (з запасом до "closed") */
                resultDataTtlMs: DurationMs.Day * EnvService.getVar('FOP_CLOSURE_APPLICATION_RESULT_DATA_TTL', 'number', 31),
                /** Час від переходу в "sending", протягом якого пробуємо подати заяву в ЄДР; після нього заява переходить у "expired" (sending_failed / sending_unconfirmed) */
                statusTimeExpiredMs: DurationMs.Hour * EnvService.getVar('FOP_CLOSURE_STATUS_TIME_EXPIRED', 'number', 24),
                /** Інтервал між повторними спробами подачі в ЄДР після технічної помилки (errorMessage не повторюється); заяви в "sending", старші за нього, розклад передає workflow повторно */
                retryIntervalMs: DurationMs.Hour * EnvService.getVar('FOP_CLOSURE_RETRY_INTERVAL', 'number', 1),
                /** К-ть днів, після яких щогодинний розклад переводить заяву зі статусу "accepted" / "rejected" / "expired" у "closed" (зникає з домашнього екрана, видаляються PDF заяви, виписка й дані) */
                statusTimeClosedMs: DurationMs.Day * EnvService.getVar('FOP_CLOSURE_APPLICATION_CLOSED', 'number', 30),
                /** К-ть років, після яких щогодинний розклад остаточно видаляє записи "closed" / "cancelled" (рахується від statusDate) */
                closedRetentionYears: EnvService.getVar('FOP_CLOSURE_CLOSED_RETENTION_YEARS', 'number', 5),
                /** Вік чернетки, після якого щогодинний розклад скасовує її (cancelled_by_system), якщо її не скасував таймер workflow */
                outdatedDraftAgeMs: DurationMs.Hour * EnvService.getVar('FOP_CLOSURE_OUTDATED_DRAFT_AGE', 'number', 48),
                /** Вік заяви в "sending" (від переходу в "sending"), після якого щогодинний розклад переводить її в "expired" (sending_unconfirmed), якщо workflow її не завершив: бюджет подачі 24 год + запас 2 год, щоб не перебити живий workflow */
                unconfirmedSendingAgeMs: DurationMs.Hour * EnvService.getVar('FOP_CLOSURE_UNCONFIRMED_SENDING_AGE', 'number', 26),
                /** К-ть заяв, які щогодинний розклад читає з БД за один запит; розклад іде пачками, доки заяви не закінчаться */
                batchDocumentsSize: EnvService.getVar('FOP_CLOSURE_BATCH_DOCUMENTS_SIZE', 'number', 50),
                /** К-ть днів резервного зберігання PDF заяви й виписки у File Service, якщо їх не видалило скасування чи "closed" */
                fileTtlS: DurationS.Day * EnvService.getVar('FOP_CLOSURE_FILE_TTL', 'number', 35),
                /** Назва PDF-файлу заяви (до назви додається "<FOP_CLOSURE_PDF_FILE_NAME>-{applicationId}.pdf") */
                applicationFileName: EnvService.getVar('FOP_CLOSURE_PDF_FILE_NAME', 'string', 'fop-closure-application'),
                /** Назва PDF-файлу виписки ЄДР «Виписка про закриття ФОП» (до назви додається "<FOP_CLOSURE_EXTRACT_FILE_NAME>-{applicationId}.pdf") */
                extractFileName: EnvService.getVar('FOP_CLOSURE_EXTRACT_FILE_NAME', 'string', 'fop-closure-extract'),
            },
            /**
             * TODO: the document name and the recipient are not known yet (docs/fopClosure/ba-questions.md)
             */
            signature: {
                documents: [EnvService.getVar('FOP_CLOSURE_SIGNATURE_DOCUMENT_NAME', 'string', 'fop-closure-application')],
                recipient: {
                    name: EnvService.getVar('FOP_CLOSURE_SIGNATURE_RECIPIENT_NAME', 'string', 'recipient'),
                    address: EnvService.getVar('FOP_CLOSURE_SIGNATURE_RECIPIENT_ADDRESS', 'string', 'address'),
                },
                skipSignatureVerification: !envService.isProd() && EnvService.getVar('SKIP_SIGNATURE_VERIFICATION', 'boolean', false),
            },
        },

        providers: {
            edr: {
                /** Тайм-аут запитів до ЄДР у запиті користувача (ms): пошук ФОП, перевірка можливості реєстраційної дії */
                requestTimeoutMs: EnvService.getVar('FOP_CLOSURE_EDR_EXTERNAL_TIMEOUT', 'number', DurationMs.Second * 10),
                /**
                 * Тайм-аут подачі заяви `register-subject-auto-stop` (ms). Подача йде у фоновому workflow, тож чекаємо довше,
                 * як ветерани (ЄДРВВ, 25 с) і будівельне повідомлення (ЄДЕССБ, 30 с). Має бути меншим за
                 * `startToCloseTimeout` activity `submitApplication` у workflow (1 хв)
                 */
                submissionTimeoutMs: EnvService.getVar('FOP_CLOSURE_EDR_SUBMISSION_TIMEOUT', 'number', DurationMs.Second * 30),
                /**
                 * Тайм-аут отримання виписки `subject-auto-stop-extract` (ms). Виписку отримує фоновий workflow, тож чекаємо, як на подачу.
                 * Має бути меншим за `startToCloseTimeout` activity `fetchExtract` у workflow (1 хв)
                 */
                extractTimeoutMs: EnvService.getVar('FOP_CLOSURE_EDR_EXTRACT_TIMEOUT', 'number', DurationMs.Second * 30),
            },
        },

        rabbit: {
            serviceRulesConfig,

            [QueueConnectionType.Internal]: {
                connection: {
                    hostname: EnvService.getVar('RABBIT_HOST', 'string'),
                    port: EnvService.getVar('RABBIT_PORT', 'number'),
                    username: await envService.getSecret('RABBIT_USERNAME', { accessor: 'username' }),
                    password: await envService.getSecret('RABBIT_PASSWORD', { accessor: 'password' }),
                    heartbeat: EnvService.getVar('RABBIT_HEARTBEAT', 'number'),
                },
                socketOptions: {
                    clientProperties: {
                        applicationName: `${serviceName} Service`,
                    },
                },
                reconnectOptions: {
                    reconnectEnabled: true,
                },
                listenerOptions: {
                    prefetchCount: EnvService.getVar('RABBIT_QUEUE_PREFETCH_COUNT', 'number', 10),
                },
                declareOptions: {
                    assertQueues: EnvService.getVar('RABBIT_ASSERT_QUEUES', 'boolean'),
                    assertExchanges: EnvService.getVar('RABBIT_ASSERT_EXCHANGES', 'boolean'),
                    queuesOptions: {
                        type: QueueTypes.Quorum,
                        options: {
                            durable: true,
                        },
                    },
                },
                // Uncomment if listening to scheduled tasks needed
                // scheduledTaskQueueName: ScheduledTaskQueueName.,
                // Uncomment if listening to internal bus events needed
                // queueName: InternalQueueName.,
            },

            [QueueConnectionType.External]: {
                connection: {
                    hostname: EnvService.getVar('EXTERNAL_RABBIT_HOST', 'string'),
                    port: EnvService.getVar('EXTERNAL_RABBIT_PORT', 'number'),
                    username: await envService.getSecret('EXTERNAL_RABBIT_USERNAME', { accessor: 'username' }),
                    password: await envService.getSecret('EXTERNAL_RABBIT_PASSWORD', { accessor: 'password' }),
                    heartbeat: EnvService.getVar('EXTERNAL_RABBIT_HEARTBEAT', 'number'),
                },
                socketOptions: {
                    clientProperties: {
                        applicationName: `${serviceName} Service`,
                    },
                },
                reconnectOptions: {
                    reconnectEnabled: true,
                },
                listenerOptions: {
                    prefetchCount: EnvService.getVar('EXTERNAL_RABBIT_QUEUE_PREFETCH_COUNT', 'number', 1),
                },
                declareOptions: {
                    assertQueues: EnvService.getVar('EXTERNAL_RABBIT_ASSERT_QUEUES', 'boolean'),
                    assertExchanges: EnvService.getVar('EXTERNAL_RABBIT_ASSERT_EXCHANGES', 'boolean'),
                    queuesOptions: {
                        type: QueueTypes.Quorum,
                        options: {
                            durable: true,
                        },
                    },
                },
                custom: {
                    responseRoutingKeyPrefix: EnvService.getVar('EXTERNAL_RABBIT_RESPONSE_ROUTING_KEY_PREFIX', 'string', null),
                },
            },
        },
    }) satisfies BaseConfig & Record<string, unknown>

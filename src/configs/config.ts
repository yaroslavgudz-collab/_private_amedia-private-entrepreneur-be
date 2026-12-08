import { BaseConfig } from '@diia-inhouse/diia-app'

import { QueueConnectionType, QueueTypes } from '@diia-inhouse/diia-queue'
import { EnvService } from '@diia-inhouse/env'
import { RedisOptions } from '@diia-inhouse/redis'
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

        grpc: {},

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

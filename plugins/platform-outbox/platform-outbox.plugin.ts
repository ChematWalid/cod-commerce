import {
  JOB_PRESENCE,
  JobReconciler,
  type JobPresencePort,
  PLATFORM_CLOCK,
  PlatformJobsPlugin,
} from '@cod/plugin-platform-jobs';
import { PlatformPartitionsPlugin } from '@cod/plugin-platform-partitions';
import { SNOWFLAKE_ID_GENERATOR, TenancyPlugin } from '@cod/plugin-tenancy';
import { Inject } from '@nestjs/common';
import { Logger, PluginCommonModule, VendurePlugin } from '@vendure/core';
import { OutboxConsumerRegistry } from './application/consumer-registry';
import { DeliveryRunner } from './application/delivery-runner';
import { OutboxReconcileSource } from './application/outbox-reconcile-source';
import { OutboxRetry } from './application/outbox-retry.service';
import { OutboxRelayService } from './application/outbox-relay.service';
import { OutboxSweeper } from './application/outbox-sweeper';
import { OutboxService } from './application/outbox.service';
import { RemovedConsumers } from './application/removed-consumers';
import type {
  OutboxAnnouncerPort,
  OutboxDueScanPort,
  OutboxClock,
  OutboxEnvironment,
  OutboxIdSource,
  OutboxLogger,
  OutboxPorts,
  OutboxQueuesPort,
  OutboxScopesPort,
  OutboxStorePort,
} from './application/ports';
import {
  OUTBOX_ANNOUNCER,
  OUTBOX_CLOCK,
  OUTBOX_DUE_SCAN,
  OUTBOX_ENVIRONMENT,
  OUTBOX_IDS,
  OUTBOX_LOGGER,
  OUTBOX_PORTS,
  OUTBOX_QUEUES,
  OUTBOX_SCOPES,
  OUTBOX_STORE,
} from './application/tokens';
import { jobsHealthSchema } from './api/jobs-health.schema';
import { JobsHealthResolver } from './api/jobs-health.resolver';
import { OUTBOX_LOG_CONTEXT, OUTBOX_SWEEPER_TASK_ID } from './domain/constants';
import { AfterCommitRelaySubscriber } from './infrastructure/after-commit-relay.subscriber';
import { EventBusOutboxAnnouncer } from './infrastructure/event-bus-outbox-announcer';
import { OutboxDeliveryEntity } from './infrastructure/outbox-delivery.entity';
import { OutboxEventEntity } from './infrastructure/outbox-event.entity';
import { OtelOutboxDeliveryMeter } from './infrastructure/outbox-delivery.meter';
import { OutboxBootstrap } from './infrastructure/outbox-bootstrap';
import { PostgresOutboxDueScan } from './infrastructure/outbox-due-scan';
import { OutboxStoreChangedHook } from './infrastructure/store-changed.outbox';
import { outboxSweeperTask } from './infrastructure/outbox-tasks';
import { PlatformOutboxQueues } from './infrastructure/platform-outbox-queues';
import { TypeOrmOutboxStore } from './infrastructure/typeorm-outbox.repositories';
import { VendureOutboxScopes } from './infrastructure/vendure-outbox-scopes';

const outboxLogger: OutboxLogger = {
  error: (message) => {
    Logger.error(message, OUTBOX_LOG_CONTEXT);
  },
  warn: (message) => {
    Logger.warn(message, OUTBOX_LOG_CONTEXT);
  },
};

/**
 * The transactional outbox (ADR 0016, D104-D107). Features write events with `OutboxService.add` inside their own
 * transaction and register `OutboxConsumer`s with `OutboxConsumerRegistry.register` in `onModuleInit`; this plugin
 * relays the committed events and runs each delivery exactly once for its database effects.
 */
@VendurePlugin({
  imports: [PluginCommonModule, TenancyPlugin, PlatformJobsPlugin, PlatformPartitionsPlugin],
  entities: [OutboxEventEntity, OutboxDeliveryEntity],
  configuration: (config) => {
    config.schedulerOptions.tasks = [
      ...config.schedulerOptions.tasks.filter((task) => task.id !== OUTBOX_SWEEPER_TASK_ID),
      outboxSweeperTask,
    ];
    return config;
  },
  adminApiExtensions: { schema: jobsHealthSchema, resolvers: [JobsHealthResolver] },
  providers: [
    PostgresOutboxDueScan,
    { provide: OUTBOX_DUE_SCAN, useExisting: PostgresOutboxDueScan },
    TypeOrmOutboxStore,
    { provide: OUTBOX_STORE, useExisting: TypeOrmOutboxStore },
    { provide: OUTBOX_SCOPES, useClass: VendureOutboxScopes },
    { provide: OUTBOX_ANNOUNCER, useClass: EventBusOutboxAnnouncer },
    PlatformOutboxQueues,
    { provide: OUTBOX_QUEUES, useExisting: PlatformOutboxQueues },
    { provide: OUTBOX_LOGGER, useValue: outboxLogger },
    { provide: OUTBOX_CLOCK, useExisting: PLATFORM_CLOCK },
    { provide: OUTBOX_IDS, useExisting: SNOWFLAKE_ID_GENERATOR },
    {
      provide: OUTBOX_PORTS,
      useFactory: (store: OutboxStorePort, scopes: OutboxScopesPort, queues: OutboxQueuesPort): OutboxPorts => ({
        store,
        scopes,
        queues,
      }),
      inject: [OUTBOX_STORE, OUTBOX_SCOPES, OUTBOX_QUEUES],
    },
    {
      provide: OUTBOX_ENVIRONMENT,
      useFactory: (clock: OutboxClock): OutboxEnvironment => ({
        logger: outboxLogger,
        clock,
        meter: new OtelOutboxDeliveryMeter(),
      }),
      inject: [OUTBOX_CLOCK],
    },
    AfterCommitRelaySubscriber,
    OutboxBootstrap,
    // Tenancy's `store.changed`, written in the store change's transaction (D3204, D3218).
    OutboxStoreChangedHook,
    {
      provide: OutboxConsumerRegistry,
      useFactory: (queues: OutboxQueuesPort) => new OutboxConsumerRegistry(queues),
      inject: [OUTBOX_QUEUES],
    },
    {
      provide: OutboxService,
      useFactory: (
        store: OutboxStorePort,
        announcer: OutboxAnnouncerPort,
        ids: OutboxIdSource,
        environment: OutboxEnvironment,
      ) => new OutboxService(store, announcer, ids, environment),
      inject: [OUTBOX_STORE, OUTBOX_ANNOUNCER, OUTBOX_IDS, OUTBOX_ENVIRONMENT],
    },
    {
      provide: OutboxRelayService,
      useFactory: (ports: OutboxPorts, registry: OutboxConsumerRegistry, environment: OutboxEnvironment) =>
        new OutboxRelayService(ports, registry, environment),
      inject: [OUTBOX_PORTS, OutboxConsumerRegistry, OUTBOX_ENVIRONMENT],
    },
    {
      provide: OutboxSweeper,
      useFactory: (
        scan: OutboxDueScanPort,
        queues: OutboxQueuesPort,
        presence: JobPresencePort,
        environment: OutboxEnvironment,
      ) => new OutboxSweeper(scan, queues, presence, environment),
      inject: [OUTBOX_DUE_SCAN, OUTBOX_QUEUES, JOB_PRESENCE, OUTBOX_ENVIRONMENT],
    },
    {
      provide: RemovedConsumers,
      useFactory: (
        scan: OutboxDueScanPort,
        ports: OutboxPorts,
        registry: OutboxConsumerRegistry,
        environment: OutboxEnvironment,
      ) => new RemovedConsumers(scan, ports, registry, environment),
      inject: [OUTBOX_DUE_SCAN, OUTBOX_PORTS, OutboxConsumerRegistry, OUTBOX_ENVIRONMENT],
    },
    {
      provide: OutboxReconcileSource,
      useFactory: (
        scan: OutboxDueScanPort,
        ports: OutboxPorts,
        registry: OutboxConsumerRegistry,
        environment: OutboxEnvironment,
      ) => new OutboxReconcileSource(scan, ports, registry, environment),
      inject: [OUTBOX_DUE_SCAN, OUTBOX_PORTS, OutboxConsumerRegistry, OUTBOX_ENVIRONMENT],
    },
    {
      provide: OutboxRetry,
      useFactory: (ports: OutboxPorts, registry: OutboxConsumerRegistry, environment: OutboxEnvironment) =>
        new OutboxRetry(ports, registry, environment),
      inject: [OUTBOX_PORTS, OutboxConsumerRegistry, OUTBOX_ENVIRONMENT],
    },
    {
      // Built at module start, which binds it to the registry: every consumer queue then runs deliveries through it.
      provide: DeliveryRunner,
      useFactory: (ports: OutboxPorts, registry: OutboxConsumerRegistry, environment: OutboxEnvironment) =>
        new DeliveryRunner(ports, registry, environment),
      inject: [OUTBOX_PORTS, OutboxConsumerRegistry, OUTBOX_ENVIRONMENT],
    },
  ],
  exports: [OutboxService, OutboxRetry, OutboxConsumerRegistry, OUTBOX_DUE_SCAN],
  compatibility: '^3.8.0',
})
export class PlatformOutboxPlugin {
  constructor(
    @Inject(OutboxConsumerRegistry) private readonly registry: OutboxConsumerRegistry,
    @Inject(JobReconciler) private readonly reconciler: JobReconciler,
    @Inject(OutboxReconcileSource) private readonly reconcileSource: OutboxReconcileSource,
    @Inject(OUTBOX_ENVIRONMENT) private readonly environment: OutboxEnvironment,
  ) {}

  /**
   * Every `onModuleInit` has run: consumers can no longer register, each starts its delivery counts at 0, and the
   * reconciler, which checks the deliveries too (D105), learns all their queues.
   */
  onApplicationBootstrap(): void {
    this.registry.close();
    this.environment.meter?.seed(this.registry.names());
    this.reconciler.registerSource(this.reconcileSource);
  }
}

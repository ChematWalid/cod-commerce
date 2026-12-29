import { PLATFORM_CLOCK, type PlatformClock, PlatformJobsPlugin, TaskHeartbeatReader } from '@cod/plugin-platform-jobs';
import { OUTBOX_DUE_SCAN, PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import {
  type DispatchBacklogSource,
  type InboundGatewaySource,
  type LocationsShortSource,
  QUEUE_POOLS,
} from '@cod/shared';
import { Inject, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ConfigService, Logger, PluginCommonModule, VendurePlugin } from '@vendure/core';
import { PlatformGaugesService } from './application/platform-gauges.service';
import type { OutboxBacklogPort, QueueSnapshotPort, SpoolLengthPort, TaskSuccessPort } from './application/ports';
import { METRICS_LOG_CONTEXT } from './domain/constants';
import { BullMqQueueSnapshot } from './infrastructure/bullmq-queue-snapshot';
import { ModuleDispatchBacklog } from './infrastructure/module-dispatch-backlog';
import { ModuleInboundGateway } from './infrastructure/module-inbound-gateway';
import { ModuleLocationsShort } from './infrastructure/module-locations-short';
import { ModuleSpoolLength } from './infrastructure/module-spool-length';
import { OtelGaugeExporter } from './infrastructure/otel-gauge-exporter';

const metricsLogger = {
  error: (message: string): void => {
    Logger.error(message, METRICS_LOG_CONTEXT);
  },
};

const TASK_SUCCESS = Symbol('PlatformMetricsTaskSuccess');
const SPOOL_LENGTH = Symbol('PlatformMetricsSpoolLength');
const DISPATCH_BACKLOG = Symbol('PlatformMetricsDispatchBacklog');
const INBOUND_GATEWAY = Symbol('PlatformMetricsInboundGateway');
const LOCATIONS_SHORT = Symbol('PlatformMetricsLocationsShort');

const createTaskSuccess = (heartbeats: TaskHeartbeatReader, config: ConfigService): TaskSuccessPort => ({
  lastSuccess: () => heartbeats.lastSuccess(),
  scheduledTaskIds: () => config.schedulerOptions.tasks.map((task) => task.id),
});

/** The sources besides the queues: the outbox, the heartbeats, the spool, the dispatch backlog, the webhooks and the clock. */
interface GaugeInputs {
  readonly outbox: OutboxBacklogPort;
  readonly tasks: TaskSuccessPort;
  readonly spool: SpoolLengthPort;
  readonly dispatch: DispatchBacklogSource;
  readonly webhooks: InboundGatewaySource;
  readonly locations: LocationsShortSource;
  readonly clock: PlatformClock;
}

const GAUGE_INPUTS = Symbol('PlatformMetricsGaugeInputs');

const createGauges = (
  queues: QueueSnapshotPort,
  { outbox, tasks, spool, dispatch, webhooks, locations, clock }: GaugeInputs,
): PlatformGaugesService =>
  new PlatformGaugesService({
    queues,
    pools: QUEUE_POOLS,
    outbox,
    tasks,
    spool,
    dispatch,
    webhooks,
    locations,
    now: () => clock.now(),
    logger: metricsLogger,
  });

/**
 * The platform gauges of ADR 0015 that no request emits (outbox backlog, scheduler heartbeats, queue depth per
 * pool and job name, the intake spool's length read by token, D3418), on the OpenTelemetry meter. The server
 * registers it on the worker only: the values are platform-wide, so one role reports them. It declares no entity.
 */
@VendurePlugin({
  imports: [PluginCommonModule, PlatformJobsPlugin, PlatformOutboxPlugin],
  providers: [
    BullMqQueueSnapshot,
    { provide: TASK_SUCCESS, useFactory: createTaskSuccess, inject: [TaskHeartbeatReader, ConfigService] },
    { provide: SPOOL_LENGTH, useFactory: (modules: ModuleRef) => new ModuleSpoolLength(modules), inject: [ModuleRef] },
    {
      provide: DISPATCH_BACKLOG,
      useFactory: (modules: ModuleRef) => new ModuleDispatchBacklog(modules),
      inject: [ModuleRef],
    },
    {
      provide: INBOUND_GATEWAY,
      useFactory: (modules: ModuleRef) => new ModuleInboundGateway(modules),
      inject: [ModuleRef],
    },
    {
      provide: LOCATIONS_SHORT,
      useFactory: (modules: ModuleRef) => new ModuleLocationsShort(modules),
      inject: [ModuleRef],
    },
    {
      provide: GAUGE_INPUTS,
      // eslint-disable-next-line max-params -- wiring: one argument per source
      useFactory: (
        outbox: OutboxBacklogPort,
        tasks: TaskSuccessPort,
        spool: SpoolLengthPort,
        dispatch: DispatchBacklogSource,
        webhooks: InboundGatewaySource,
        locations: LocationsShortSource,
        clock: PlatformClock,
      ) => ({ outbox, tasks, spool, dispatch, webhooks, locations, clock }),
      inject: [
        OUTBOX_DUE_SCAN,
        TASK_SUCCESS,
        SPOOL_LENGTH,
        DISPATCH_BACKLOG,
        INBOUND_GATEWAY,
        LOCATIONS_SHORT,
        PLATFORM_CLOCK,
      ],
    },
    { provide: PlatformGaugesService, useFactory: createGauges, inject: [BullMqQueueSnapshot, GAUGE_INPUTS] },
    {
      provide: OtelGaugeExporter,
      useFactory: (gauges: PlatformGaugesService) => new OtelGaugeExporter(gauges),
      inject: [PlatformGaugesService],
    },
  ],
  compatibility: '^3.8.0',
})
export class PlatformMetricsPlugin implements OnApplicationBootstrap, OnApplicationShutdown {
  constructor(@Inject(OtelGaugeExporter) private readonly exporter: OtelGaugeExporter) {}

  onApplicationBootstrap(): void {
    this.exporter.start();
  }

  onApplicationShutdown(): void {
    this.exporter.stop();
  }
}

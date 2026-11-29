import { PLATFORM_CLOCK, type PlatformClock, PlatformJobsPlugin, TaskHeartbeatReader } from '@cod/plugin-platform-jobs';
import { OUTBOX_DUE_SCAN, PlatformOutboxPlugin } from '@cod/plugin-platform-outbox';
import { QUEUE_POOLS } from '@cod/shared';
import { Inject, type OnApplicationBootstrap, type OnApplicationShutdown } from '@nestjs/common';
import { ModuleRef } from '@nestjs/core';
import { ConfigService, Logger, PluginCommonModule, VendurePlugin } from '@vendure/core';
import { PlatformGaugesService } from './application/platform-gauges.service';
import type { OutboxBacklogPort, QueueSnapshotPort, SpoolLengthPort, TaskSuccessPort } from './application/ports';
import { METRICS_LOG_CONTEXT } from './domain/constants';
import { BullMqQueueSnapshot } from './infrastructure/bullmq-queue-snapshot';
import { ModuleSpoolLength } from './infrastructure/module-spool-length';
import { OtelGaugeExporter } from './infrastructure/otel-gauge-exporter';

const metricsLogger = {
  error: (message: string): void => {
    Logger.error(message, METRICS_LOG_CONTEXT);
  },
};

const TASK_SUCCESS = Symbol('PlatformMetricsTaskSuccess');
const SPOOL_LENGTH = Symbol('PlatformMetricsSpoolLength');

const createTaskSuccess = (heartbeats: TaskHeartbeatReader, config: ConfigService): TaskSuccessPort => ({
  lastSuccess: () => heartbeats.lastSuccess(),
  scheduledTaskIds: () => config.schedulerOptions.tasks.map((task) => task.id),
});

/** The sources besides the queues: the outbox, the heartbeats, the spool and the clock. */
interface GaugeInputs {
  readonly outbox: OutboxBacklogPort;
  readonly tasks: TaskSuccessPort;
  readonly spool: SpoolLengthPort;
  readonly clock: PlatformClock;
}

const GAUGE_INPUTS = Symbol('PlatformMetricsGaugeInputs');

const createGauges = (queues: QueueSnapshotPort, { outbox, tasks, spool, clock }: GaugeInputs): PlatformGaugesService =>
  new PlatformGaugesService({
    queues,
    pools: QUEUE_POOLS,
    outbox,
    tasks,
    spool,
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
      provide: GAUGE_INPUTS,
      useFactory: (
        outbox: OutboxBacklogPort,
        tasks: TaskSuccessPort,
        spool: SpoolLengthPort,
        clock: PlatformClock,
      ) => ({
        outbox,
        tasks,
        spool,
        clock,
      }),
      inject: [OUTBOX_DUE_SCAN, TASK_SUCCESS, SPOOL_LENGTH, PLATFORM_CLOCK],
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

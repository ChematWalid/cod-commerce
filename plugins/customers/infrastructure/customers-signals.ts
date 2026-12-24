import { type Counter, type Meter, metrics, SpanStatusCode, type Tracer, trace } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import type {
  BlockCancels,
  BlockOutcome,
  CustomersSignals,
  ProjectionEventOutcome,
  RebuildBusinessOutcome,
  RebuildRunOutcome,
} from '../application/ports/customers-signals.port';
import {
  CUSTOMERS_LOG_EVENTS,
  CUSTOMERS_METER_NAME,
  CUSTOMERS_METRICS,
  CUSTOMERS_TRACER_NAME,
} from '../domain/constants';

const LOG_CONTEXT = 'CustomersSignals';

interface Instruments {
  readonly projectionEvents: Counter;
  readonly blocks: Counter;
  readonly blockCancels: Counter;
  readonly rebuildBusinesses: Counter;
  readonly rebuildRuns: Counter;
}

function instrumentsOn(meter: Meter): Instruments {
  const counter = (name: string, description: string): Counter => meter.createCounter(name, { description });
  return {
    projectionEvents: counter(CUSTOMERS_METRICS.projectionEvents, 'Customer projection deliveries, by outcome'),
    blocks: counter(CUSTOMERS_METRICS.blocks, 'Customer blocks, by outcome'),
    blockCancels: counter(CUSTOMERS_METRICS.blockCancels, 'Unshipped orders a block cancelled, skipped or failed'),
    rebuildRuns: counter(CUSTOMERS_METRICS.rebuildRuns, 'Nightly rebuild runs, by how they ended'),
    rebuildBusinesses: counter(
      CUSTOMERS_METRICS.rebuildBusinesses,
      'Businesses the nightly rebuild recounted or failed',
    ),
  };
}

/**
 * The customers signals as OTel counters on the platform meter and spans on the customers tracer: no-ops until an
 * SDK is registered (ADR 0015), instruments taken on first use. Every label is a closed set, and every record goes
 * through one guard, so a failing meter never changes or fails a block or a delivery.
 */
export class OtelCustomersSignals implements CustomersSignals {
  private instruments: Instruments | undefined;

  constructor(
    private readonly meterOf: () => Meter = () => metrics.getMeter(CUSTOMERS_METER_NAME),
    private readonly tracerOf: () => Tracer = () => trace.getTracer(CUSTOMERS_TRACER_NAME),
  ) {}

  /**
   * The series an alert takes `increase()` of start at 0: one that first appears at 1 shows no increase, so the first
   * lost activity row or failed cancel would not notify.
   */
  onApplicationBootstrap(): void {
    this.guard((on) => {
      on.blocks.add(0, { outcome: 'audit_failed' });
      on.blockCancels.add(0, { outcome: 'failed' });
    });
  }

  projectionEvent(outcome: ProjectionEventOutcome): void {
    this.guard((on) => {
      on.projectionEvents.add(1, { outcome });
    });
  }

  blockEnded(outcome: BlockOutcome): void {
    this.guard((on) => {
      on.blocks.add(1, { outcome });
    });
  }

  blockCancelled({ cancelled, skipped, failed }: BlockCancels): void {
    this.guard((on) => {
      if (cancelled > 0) on.blockCancels.add(cancelled, { outcome: 'cancelled' });
      if (skipped > 0) on.blockCancels.add(skipped, { outcome: 'skipped' });
      if (failed > 0) on.blockCancels.add(failed, { outcome: 'failed' });
    });
  }

  rebuildBusiness(outcome: RebuildBusinessOutcome): void {
    this.guard((on) => {
      on.rebuildBusinesses.add(1, { outcome });
    });
  }

  rebuildRun(outcome: RebuildRunOutcome): void {
    this.guard((on) => {
      on.rebuildRuns.add(1, { outcome });
    });
  }

  traced<T>(name: string, work: () => Promise<T>): Promise<T> {
    return this.tracerOf().startActiveSpan(name, async (span) => {
      try {
        return await work();
      } catch (error: unknown) {
        span.setStatus({ code: SpanStatusCode.ERROR, message: error instanceof Error ? error.name : typeof error });
        throw error;
      } finally {
        span.end();
      }
    });
  }

  /** Records through the instruments; a failing meter is logged (its error class only) and never reaches the caller. */
  private guard(record: (on: Instruments) => void): void {
    try {
      this.instruments ??= instrumentsOn(this.meterOf());
      record(this.instruments);
    } catch (error: unknown) {
      const errorClass = error instanceof Error ? error.name : typeof error;
      Logger.warn(JSON.stringify({ event: CUSTOMERS_LOG_EVENTS.signalsFailed, errorClass }), LOG_CONTEXT);
    }
  }
}

/** The one instance the plugin injects behind `CUSTOMERS_SIGNALS`. */
export const customersSignals = new OtelCustomersSignals();

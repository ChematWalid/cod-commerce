import { type Meter, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import {
  DISTRIBUTION_METER_NAME,
  DISTRIBUTION_SPANS,
  DISTRIBUTION_TRACER_NAME,
  MS_PER_SECOND,
} from '../../domain/constants';
import type { AssignmentFlag, ReclaimSignals } from '../../domain/ports/reclaim.port';
import type { DistributionSignals, ManualAssignSignals } from '../../domain/ports/signals.port';
import { type Instruments, instrumentsOn } from './instruments';

const LOG_CONTEXT = 'Distribution';

/** How many members each reason passed over: a closed set of keys, whatever the team's size. */
function skipCounts(skips: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const reason of skips) counts[reason] = (counts[reason] ?? 0) + 1;
  return counts;
}

/** The class name of a failure, never its message (it may carry values). */
const errorClassOf = (error: unknown): string => (error instanceof Error ? error.name : typeof error);

/**
 * Distribution's signals (D4420) as OTel counters and histograms on the platform meter and structured JSON log lines
 * with an `event` name: no-ops until an SDK is registered (ADR 0015), instruments taken on first use. Every label is a
 * closed set, and no line holds a name, phone, address or member id. Every method goes through one guard, so a failing
 * meter or logger never changes an assignment or a reclaim.
 */
@Injectable()
export class OtelDistributionSignals implements DistributionSignals, ManualAssignSignals, ReclaimSignals {
  private instruments: Instruments | undefined;

  constructor(private readonly meterOf: () => Meter = () => metrics.getMeter(DISTRIBUTION_METER_NAME)) {}

  assigned({ how, reason, mode, skips, seconds }: Parameters<DistributionSignals['assigned']>[0]): void {
    this.guard((on) => {
      on.assignments.add(1, { kind: how, reason, mode });
      on.assignDuration.record(seconds);
      this.countSkips(on, skips);
      Logger.info(JSON.stringify({ event: 'distribution.assigned', how, reason, mode }), LOG_CONTEXT);
    });
  }

  unassignedLeft({ mode, skips }: Parameters<DistributionSignals['unassignedLeft']>[0]): void {
    this.guard((on) => {
      on.noneEligible.add(1, { mode });
      this.countSkips(on, skips);
      Logger.info(
        JSON.stringify({ event: 'distribution.unassigned-left', mode, skips: skipCounts(skips) }),
        LOG_CONTEXT,
      );
    });
  }

  settingsInvalid(): void {
    this.guard((on) => {
      on.settingsInvalid.add(1);
    });
  }

  picking<T>(work: () => Promise<T>): Promise<T> {
    return this.traced(DISTRIBUTION_SPANS.pick, work);
  }

  itemEnded({ outcome, reason }: Parameters<ManualAssignSignals['itemEnded']>[0]): void {
    this.guard((on) => {
      on.manualItems.add(1, { outcome });
      if (outcome === 'assigned') on.assignments.add(1, { kind: 'manual', reason });
    });
  }

  assignFailed({ orderId, error }: Parameters<ManualAssignSignals['assignFailed']>[0]): void {
    this.guard((on) => {
      on.manualItems.add(1, { outcome: 'failed' });
      Logger.error(JSON.stringify({ event: 'distribution.manual-assign.failed', orderId, error }), LOG_CONTEXT);
    });
  }

  assigning<T>(work: () => Promise<T>): Promise<T> {
    return this.traced(DISTRIBUTION_SPANS.manualAssign, work);
  }

  reclaimed({ outcome }: Parameters<ReclaimSignals['reclaimed']>[0]): void {
    this.guard((on) => {
      on.reclaims.add(1, { outcome });
      Logger.info(JSON.stringify({ event: 'distribution.reclaimed', outcome }), LOG_CONTEXT);
    });
  }

  flagged(flag: AssignmentFlag): void {
    this.guard((on) => {
      on.reclaims.add(1, { outcome: 'flagged' });
      Logger.warn(JSON.stringify({ event: 'distribution.flagged', ...flag }), LOG_CONTEXT);
    });
  }

  reclaimFailed({ businessId, codOrderId, error }: Parameters<ReclaimSignals['reclaimFailed']>[0]): void {
    this.guard((on) => {
      on.reclaims.add(1, { outcome: 'failed' });
      const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : null;
      const line = {
        event: 'distribution.reclaim.failed',
        businessId,
        codOrderId,
        errorClass: errorClassOf(error),
        code,
      };
      Logger.error(JSON.stringify(line), LOG_CONTEXT);
    });
  }

  async running<T>(work: () => Promise<T>): Promise<T> {
    const started = performance.now();
    try {
      return await this.traced(DISTRIBUTION_SPANS.reclaimRun, work);
    } finally {
      const seconds = (performance.now() - started) / MS_PER_SECOND;
      this.guard((on) => {
        on.reclaimRunDuration.record(seconds);
      });
    }
  }

  private countSkips(on: Instruments, skips: readonly string[]): void {
    for (const [reason, count] of Object.entries(skipCounts(skips))) on.memberSkips.add(count, { reason });
  }

  /** Runs `work` in an active span named `name`, marked failed when it throws. */
  private traced<T>(name: string, work: () => Promise<T>): Promise<T> {
    return trace.getTracer(DISTRIBUTION_TRACER_NAME).startActiveSpan(name, async (span) => {
      try {
        return await work();
      } catch (error: unknown) {
        span.setStatus({ code: SpanStatusCode.ERROR });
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
      Logger.warn(
        JSON.stringify({ event: 'distribution.signals.failed', errorClass: errorClassOf(error) }),
        LOG_CONTEXT,
      );
    }
  }
}

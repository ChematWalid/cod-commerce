import { type Counter, type Histogram, metrics } from '@opentelemetry/api';
import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import {
  ORDER_EXPORT_EVENTS as EVENTS,
  ORDER_OPS_METER_NAME,
  ORDER_OPS_METRICS as METRICS,
  ORDER_OPS_STANDINGS_FAILED_EVENT,
} from '../domain/constants';
import type {
  BulkActionLabel,
  ExportEnd,
  ExportOutcome,
  ListLabels,
  OrderOpsMeter,
  SpanAttributes,
  StandingsSurface,
  Annotate,
} from '../domain/ports/order-ops-meter.port';
import { inSpan } from './order-ops.tracing';

const LOG_CONTEXT = 'OrderOpsSignals';

/**
 * {@link OrderOpsMeter} on the platform meter (D3418): no-ops until an SDK is registered (ADR 0015). Instruments are
 * taken on first use, so a provider registered after boot still counts. Logs carry ids, codes and counts only (D3525).
 */
@Injectable()
export class OtelOrderOpsMeter implements OrderOpsMeter {
  private listDuration: Histogram | undefined;
  private exportDuration: Histogram | undefined;
  private exportJobs: Counter | undefined;
  private bulkActions: Counter | undefined;
  private standingsFailures: Counter | undefined;

  listQuery(labels: ListLabels, seconds: number): void {
    this.listDuration ??= this.meter().createHistogram(METRICS.LIST_DURATION, {
      unit: 's',
      description: 'Orders list and tab-count reads',
    });
    this.listDuration.record(seconds, { ...labels });
  }

  exportDone(end: ExportEnd, rowCount: number): void {
    this.ended(end, 'done');
    Logger.info(
      JSON.stringify({ event: EVENTS.DONE, exportId: end.exportId, format: end.format, mode: end.mode, rowCount }),
      LOG_CONTEXT,
    );
  }

  exportEnded(
    end: ExportEnd,
    outcome: Exclude<ExportOutcome, 'done'>,
    error: { code: string; errorClass: string },
  ): void {
    this.ended(end, outcome);
    const fields = {
      event: EVENTS.FAILED,
      exportId: end.exportId,
      format: end.format,
      mode: end.mode,
      outcome,
      errorCode: error.code,
      errorClass: error.errorClass,
    };
    Logger.warn(JSON.stringify(fields), LOG_CONTEXT);
  }

  exportGivenUp({ exportId, format }: Pick<ExportEnd, 'exportId' | 'format'>, errorCode: string): void {
    this.countExport('failed', format);
    const fields = { event: EVENTS.FAILED, exportId, format, mode: 'job', outcome: 'failed', errorCode };
    Logger.warn(JSON.stringify(fields), LOG_CONTEXT);
  }

  exportQueued(exportId: string, format: string): void {
    Logger.info(JSON.stringify({ event: EVENTS.QUEUED, exportId, format }), LOG_CONTEXT);
  }

  bulkAction(action: BulkActionLabel, outcome: 'ok' | 'refused'): void {
    this.bulkActions ??= this.meter().createCounter(METRICS.BULK_ACTIONS, {
      description: 'Orders a bulk status change ran, by status and outcome',
    });
    this.bulkActions.add(1, { action, outcome });
  }

  standingsFailed(surface: StandingsSurface, errorClass: string): void {
    this.standingsFailures ??= this.meter().createCounter(METRICS.STANDINGS_FAILED, {
      description: "Reads of the buyers' ban standing that failed and were shown as none, by surface",
    });
    this.standingsFailures.add(1, { surface });
    Logger.warn(JSON.stringify({ event: ORDER_OPS_STANDINGS_FAILED_EVENT, surface, errorClass }), LOG_CONTEXT);
  }

  span<T>(name: string, attributes: SpanAttributes, work: (annotate: Annotate) => Promise<T>): Promise<T> {
    return inSpan(name, attributes, work);
  }

  private ended({ format, mode, seconds }: ExportEnd, outcome: ExportOutcome): void {
    this.exportDuration ??= this.meter().createHistogram(METRICS.EXPORT_DURATION, {
      unit: 's',
      description: 'Orders export writes, request or worker',
    });
    this.exportDuration.record(seconds, { format, mode });
    this.countExport(outcome, format);
  }

  private countExport(outcome: ExportOutcome, format: ExportEnd['format']): void {
    this.exportJobs ??= this.meter().createCounter(METRICS.EXPORT_JOBS, {
      description: 'Orders exports by how they ended',
    });
    this.exportJobs.add(1, { outcome, format });
  }

  private meter() {
    return metrics.getMeter(ORDER_OPS_METER_NAME);
  }
}

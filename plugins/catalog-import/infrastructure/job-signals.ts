import { quietly } from '@cod/shared';
import { Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import { type Counter, type Histogram, metrics, SpanStatusCode, trace } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import {
  type ImportSignalsPort,
  JOB_OUTCOMES,
  type JobReport,
  ROW_RESULTS,
  type SignalledJob,
} from '../application/ports/job-signals.port';
import {
  IMPORT_DURATION_BUCKETS_SECONDS,
  IMPORT_DURATION_METRIC,
  IMPORT_JOBS_METRIC,
  IMPORT_ROWS_METRIC,
  PLATFORM_METER_NAME,
} from '../domain/constants';
import { type JobTable, tableOfKind } from '../domain/job-kinds';

const LOG_CONTEXT = 'CatalogImport';
const KINDS = Object.keys(ROW_RESULTS) as JobTable[];

interface Instruments {
  readonly jobs: Counter;
  readonly rows: Counter;
  readonly duration: Histogram;
}

/** {@link ImportSignalsPort} on the platform meter; every series starts at 0 so the first failure shows. */
@Injectable()
export class OtelImportSignals implements ImportSignalsPort, OnApplicationBootstrap {
  private cached: Instruments | undefined;

  onApplicationBootstrap(): void {
    quietly(() => {
      const { jobs, rows } = this.instruments();
      for (const kind of KINDS) {
        for (const outcome of JOB_OUTCOMES) jobs.add(0, { kind, outcome });
        for (const result of ROW_RESULTS[kind]) rows.add(0, { kind, result });
      }
    });
  }

  ended(job: SignalledJob, report: JobReport): void {
    const kind = tableOfKind(job.kind);
    quietly(() => {
      if (report.outcome === 'failed') {
        const line = { event: 'catalog_import.job.failed', jobId: job.jobId, errorCode: report.errorCode };
        Logger.warn(JSON.stringify(line), LOG_CONTEXT);
      }
      if (kind === undefined) return;
      this.instruments().jobs.add(1, { kind, outcome: report.outcome });
      for (const result of ROW_RESULTS[kind]) this.instruments().rows.add(report.rows?.[result] ?? 0, { kind, result });
    });
  }

  dropped(job: SignalledJob, reason: string): void {
    const kind = tableOfKind(job.kind);
    quietly(() => {
      const line = { event: 'catalog_import.job.dropped', jobId: job.jobId, errorCode: reason };
      Logger.warn(JSON.stringify(line), LOG_CONTEXT);
      if (kind !== undefined) this.instruments().jobs.add(1, { kind, outcome: 'dropped' });
    });
  }

  run<T>(jobKind: string, work: () => Promise<T>): Promise<T> {
    const kind = tableOfKind(jobKind);
    if (kind === undefined) return work();
    const started = Date.now();
    const tracer = trace.getTracer(PLATFORM_METER_NAME);
    return tracer.startActiveSpan('catalog_import.run', { attributes: { kind } }, async (span) => {
      try {
        return await work();
      } catch (error: unknown) {
        span.setStatus({ code: SpanStatusCode.ERROR });
        throw error;
      } finally {
        span.end();
        quietly(() => {
          this.instruments().duration.record((Date.now() - started) / 1000, { kind });
        });
      }
    });
  }

  private instruments(): Instruments {
    const meter = metrics.getMeter(PLATFORM_METER_NAME);
    this.cached ??= {
      jobs: meter.createCounter(IMPORT_JOBS_METRIC, { description: 'Import and export jobs by outcome' }),
      rows: meter.createCounter(IMPORT_ROWS_METRIC, { description: 'Import and export rows by result' }),
      duration: meter.createHistogram(IMPORT_DURATION_METRIC, {
        unit: 's',
        advice: { explicitBucketBoundaries: [...IMPORT_DURATION_BUCKETS_SECONDS] },
      }),
    };
    return this.cached;
  }
}

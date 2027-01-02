import { type MeterProvider, metrics, type TracerProvider, trace } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeAll, describe, expect, it, vi } from 'vitest';
import { OtelOrderOpsMeter } from '../../infrastructure/order-ops.metrics';

interface Instrument {
  readonly kind: 'histogram' | 'counter';
  readonly name: string;
  readonly value: number;
  readonly labels: unknown;
}

/** Every value any instrument took, through an in-memory meter provider and tracer provider (D3418). */
const taken: Instrument[] = [];
const spans: { name: string; attributes: unknown; set: Record<string, unknown>; status?: number; ended: boolean }[] =
  [];

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({
      createHistogram: (name: string) => ({
        record: (value: number, labels: unknown) => taken.push({ kind: 'histogram', name, value, labels }),
      }),
      createCounter: (name: string) => ({
        add: (value: number, labels: unknown) => taken.push({ kind: 'counter', name, value, labels }),
      }),
    }),
  } as unknown as MeterProvider);
  trace.setGlobalTracerProvider({
    getTracer: () => ({
      startActiveSpan: (name: string, options: { attributes: unknown }, run: (span: unknown) => unknown) => {
        const span = {
          name,
          attributes: options.attributes,
          set: {},
          ended: false,
        } as (typeof spans)[number];
        spans.push(span);
        return run({
          setAttribute: (key: string, value: unknown) => void (span.set[key] = value),
          setStatus: ({ code }: { code: number }) => void (span.status = code),
          end: () => void (span.ended = true),
        });
      },
    }),
  } as unknown as TracerProvider);
});

afterEach(() => {
  taken.length = 0;
  spans.length = 0;
  vi.restoreAllMocks();
});

const END = { exportId: '77', format: 'xlsx', mode: 'job', seconds: 2.5 } as const;

describe('the order-ops signals on the platform meter', () => {
  it('records a list read on order_list_query_duration with kind, search and reach only', () => {
    // Arrange
    const meter = new OtelOrderOpsMeter();

    // Act
    meter.listQuery({ kind: 'counts', search: 'fuzzy', reach: 'assigned' }, 0.12);

    // Assert
    expect(taken).toEqual([
      {
        kind: 'histogram',
        name: 'order_list_query_duration',
        value: 0.12,
        labels: { kind: 'counts', search: 'fuzzy', reach: 'assigned' },
      },
    ]);
  });

  it('records a finished export on order_export_duration and order_export_jobs_total{done} and logs it without personal data', () => {
    // Arrange
    const info = vi.spyOn(Logger, 'info').mockImplementation(() => undefined);

    // Act
    new OtelOrderOpsMeter().exportDone(END, 730);

    // Assert
    expect(taken).toEqual([
      { kind: 'histogram', name: 'order_export_duration', value: 2.5, labels: { format: 'xlsx', mode: 'job' } },
      { kind: 'counter', name: 'order_export_jobs_total', value: 1, labels: { outcome: 'done', format: 'xlsx' } },
    ]);
    expect(info).toHaveBeenCalledWith(
      JSON.stringify({ event: 'order-export.done', exportId: '77', format: 'xlsx', mode: 'job', rowCount: 730 }),
      expect.any(String),
    );
  });

  it('records a failed export on order_export_jobs_total{failed} and logs its code and error class', () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    new OtelOrderOpsMeter().exportEnded(END, 'failed', { code: 'unknown', errorClass: 'TypeError' });

    // Assert
    expect(taken.map((entry) => entry.name)).toEqual(['order_export_duration', 'order_export_jobs_total']);
    expect(taken[1]?.labels).toEqual({ outcome: 'failed', format: 'xlsx' });
    expect(warn).toHaveBeenCalledWith(
      JSON.stringify({
        event: 'order-export.failed',
        exportId: '77',
        format: 'xlsx',
        mode: 'job',
        outcome: 'failed',
        errorCode: 'unknown',
        errorClass: 'TypeError',
      }),
      expect.any(String),
    );
  });

  it('counts an export whose worker was lost as failed, without a duration', () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    new OtelOrderOpsMeter().exportGivenUp({ exportId: '77', format: 'csv' }, 'stalled');

    // Assert
    expect(taken).toEqual([
      { kind: 'counter', name: 'order_export_jobs_total', value: 1, labels: { outcome: 'failed', format: 'csv' } },
    ]);
    expect(warn.mock.calls[0]?.[0]).toContain('"event":"order-export.failed","exportId":"77"');
  });

  it('records a refused export as too_many_rows', () => {
    // Arrange
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    new OtelOrderOpsMeter().exportEnded(END, 'too_many_rows', {
      code: 'order-ops.export-too-many-rows',
      errorClass: 'X',
    });

    // Assert
    expect(taken[1]?.labels).toEqual({ outcome: 'too_many_rows', format: 'xlsx' });
  });

  it('logs a queued export by its id and format alone', () => {
    // Arrange
    const info = vi.spyOn(Logger, 'info').mockImplementation(() => undefined);

    // Act
    new OtelOrderOpsMeter().exportQueued('77', 'csv');

    // Assert
    expect(info).toHaveBeenCalledWith(
      JSON.stringify({ event: 'order-export.queued', exportId: '77', format: 'csv' }),
      expect.any(String),
    );
  });

  it('counts a bulk order on order_bulk_actions_total by action and outcome', () => {
    // Act
    new OtelOrderOpsMeter().bulkAction('custom', 'refused');

    // Assert
    expect(taken).toEqual([
      { kind: 'counter', name: 'order_bulk_actions_total', value: 1, labels: { action: 'custom', outcome: 'refused' } },
    ]);
  });

  it('counts a failed standings read by surface and logs its error class without any phone', () => {
    // Arrange
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    new OtelOrderOpsMeter().standingsFailed('list', 'TimeoutError');

    // Assert
    expect(taken).toEqual([
      { kind: 'counter', name: 'order_ops_standings_failed_total', value: 1, labels: { surface: 'list' } },
    ]);
    expect(warn).toHaveBeenCalledWith(
      JSON.stringify({ event: 'order_ops.standings.failed', surface: 'list', errorClass: 'TimeoutError' }),
      expect.any(String),
    );
  });

  it('runs work in a span with its attributes and ends it, marking a throw as an error', async () => {
    // Arrange
    const meter = new OtelOrderOpsMeter();

    // Act
    const ok = await meter.span('order-ops.list', { kind: 'list' }, (annotate) => {
      annotate('rows', '<=100');
      return Promise.resolve('answer');
    });
    const failed = meter.span('order-ops.export.write', {}, () => Promise.reject(new Error('boom')));

    // Assert
    expect(ok).toBe('answer');
    await expect(failed).rejects.toThrow('boom');
    expect(spans).toMatchObject([
      { name: 'order-ops.list', attributes: { kind: 'list' }, set: { rows: '<=100' }, ended: true },
      { name: 'order-ops.export.write', status: 2, ended: true },
    ]);
  });
});

import { StoreNotFoundError, toBusinessId } from '@cod/shared';
import {
  type Attributes,
  type Meter,
  metrics,
  type Span,
  SpanStatusCode,
  trace,
  type Tracer,
} from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { OtelProfitSignals } from '../../infrastructure/profit.signals';

const SCOPE = { businessId: toBusinessId('9') };
const REPORTS = 'profit_reports_total';

function booted() {
  const counted: [string, number, Attributes][] = [];
  const timed: [string, number, Attributes][] = [];
  const spans: [string, unknown][] = [];
  const lines: unknown[] = [];
  const span = { setStatus: vi.fn(), end: vi.fn() };
  vi.spyOn(metrics, 'getMeter').mockReturnValue({
    createCounter: (name: string) => ({ add: (value: number, on: Attributes) => counted.push([name, value, on]) }),
    createHistogram: (name: string) => ({ record: (value: number, on: Attributes) => timed.push([name, value, on]) }),
  } as unknown as Meter);
  vi.spyOn(trace, 'getTracer').mockReturnValue({
    startActiveSpan: (name: string, options: unknown, work: (active: Span) => unknown) => {
      spans.push([name, options]);
      return work(span as unknown as Span);
    },
  } as unknown as Tracer);
  for (const level of ['warn', 'error'] as const) {
    vi.spyOn(Logger, level).mockImplementation((line: string) => {
      lines.push(JSON.parse(line));
    });
  }
  const signals = new OtelProfitSignals();
  signals.onApplicationBootstrap();
  const seeded = counted.splice(0);
  return { signals, seeded, counted, timed, spans, lines, span };
}

afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe('the signals of the profit report', () => {
  it('start every view and outcome at 0', () => {
    const { seeded } = booted();

    expect(seeded).toEqual(
      ['report', 'health', 'changes', 'products', 'wilayas', 'ads'].flatMap((view) =>
        ['answered', 'refused', 'failed'].map((outcome) => [REPORTS, 0, { view, outcome }]),
      ),
    );
  });

  it('count and time an answer inside its span', async () => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { signals, counted, timed, spans, span } = booted();

    const answer = await signals.measured('report', SCOPE, () => {
      vi.advanceTimersByTime(1_500);
      return Promise.resolve('the report');
    });

    expect(answer).toBe('the report');
    expect(counted).toEqual([[REPORTS, 1, { view: 'report', outcome: 'answered' }]]);
    expect(timed).toEqual([['profit_report_duration_seconds', 1.5, { view: 'report' }]]);
    expect(spans).toEqual([['profit.report', { attributes: { view: 'report' } }]]);
    expect(span.end).toHaveBeenCalledOnce();
  });

  it.each([
    [3_000, []],
    [3_001, [{ event: 'profit.report.slow', view: 'products', businessId: '9', seconds: 3.001 }]],
  ])('name the business of an answer over 3 s, here after %i ms', async (took, expected) => {
    vi.useFakeTimers({ toFake: ['performance'] });
    const { signals, lines } = booted();

    await signals.measured('products', SCOPE, () => {
      vi.advanceTimersByTime(took);
      return Promise.resolve('the products');
    });

    expect(lines).toEqual(expected);
  });

  it('count a refusal without a line in the log', async () => {
    const { signals, counted, timed, lines } = booted();

    await expect(signals.measured('health', SCOPE, () => Promise.reject(new StoreNotFoundError()))).rejects.toThrow(
      StoreNotFoundError,
    );

    expect(counted).toEqual([[REPORTS, 1, { view: 'health', outcome: 'refused' }]]);
    expect([timed, lines]).toEqual([[], []]);
  });

  it('count and log a failure by its business, and hand it through', async () => {
    const { signals, counted, lines, span } = booted();
    const fault = new Error('no connection');

    await expect(signals.measured('report', SCOPE, () => Promise.reject(fault))).rejects.toBe(fault);

    expect(counted).toEqual([[REPORTS, 1, { view: 'report', outcome: 'failed' }]]);
    expect(lines).toMatchObject([{ event: 'profit.report.failed', view: 'report', businessId: '9' }]);
    expect(span.setStatus).toHaveBeenCalledWith({ code: SpanStatusCode.ERROR });
    expect(span.end).toHaveBeenCalledOnce();
  });
});

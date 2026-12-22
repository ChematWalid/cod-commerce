import {
  type Context,
  createContextKey,
  type MeterProvider,
  metrics,
  propagation,
  type TextMapGetter,
  type TextMapSetter,
  trace,
  type TracerProvider,
} from '@opentelemetry/api';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { enveloped, JobTelemetry } from '../../infrastructure/job-telemetry';

const ADDER = { traceId: '1'.repeat(32), spanId: '2'.repeat(16), traceFlags: 1 };
const KEY = createContextKey('adder');
const counted: { name: string; value: number; labels: unknown }[] = [];
const spans: { name: string; links: unknown; attributes: unknown }[] = [];
let meterFails = false;

const instrument = (name: string) => {
  const record = (value: number, labels: unknown) => {
    if (meterFails) throw new Error('meter down');
    counted.push({ name, value, labels });
  };
  return { add: record, record };
};

beforeAll(() => {
  metrics.setGlobalMeterProvider({
    getMeter: () => ({ createCounter: instrument, createHistogram: instrument }),
  } as unknown as MeterProvider);
  // Stands for a W3C propagator: the adder's span as one header.
  propagation.setGlobalPropagator({
    inject: (_context: Context, carrier: unknown, setter: TextMapSetter) => {
      setter.set(carrier, 'traceparent', `00-${ADDER.traceId}-${ADDER.spanId}-01`);
      setter.set(carrier, 'baggage', 'who=someone');
    },
    extract: (context: Context, carrier: unknown, getter: TextMapGetter) =>
      getter.get(carrier, 'traceparent') === undefined ? context : trace.setSpanContext(context, ADDER),
    fields: () => ['traceparent'],
  });
  trace.setGlobalTracerProvider({
    getTracer: () => ({
      startActiveSpan: (name: string, options: { links: unknown; attributes: unknown }, _: unknown, fn: unknown) => {
        spans.push({ name, links: options.links, attributes: options.attributes });
        return (fn as (span: unknown) => unknown)({ setStatus: () => undefined, end: () => undefined, [KEY]: 1 });
      },
    }),
  } as unknown as TracerProvider);
});

beforeEach(() => {
  counted.length = 0;
  spans.length = 0;
  meterFails = false;
});

const run = (attempts: number, retries: number, work: () => Promise<void>, data = enveloped({ jobId: 'a' })) =>
  new JobTelemetry().run('dispatch', data, { attempts, retries }, work);

const results = () => counted.filter((entry) => entry.name === 'jobs_runs_total').map((entry) => entry.labels);

describe('a job added inside a span (issue 628)', () => {
  it('runs in a span that links to it, and its processor sees only its own data', async () => {
    // Arrange
    const added = enveloped({ jobId: 'a', delayMs: 5 });
    const seen: unknown[] = [];

    // Act
    await new JobTelemetry().run('dispatch', added, { attempts: 1, retries: 2 }, (own) => {
      seen.push(own);
      return Promise.resolve();
    });

    // Assert
    expect(seen).toEqual([{ jobId: 'a', delayMs: 5 }]);
    expect(spans).toEqual([
      { name: 'job.run', links: [{ context: ADDER }], attributes: { queue: 'dispatch', attempt: 1 } },
    ]);
    expect(JSON.stringify(added)).not.toContain('someone');
  });
});

describe('the run metrics of a job (issue 556)', () => {
  it('counts a run as ok and records its wait and duration by queue only', async () => {
    // Act
    await run(1, 2, () => Promise.resolve());

    // Assert
    expect(results()).toEqual([{ queue: 'dispatch', result: 'ok' }]);
    expect(counted.map((entry) => entry.name).sort()).toEqual([
      'job_run_duration_seconds',
      'job_wait_seconds',
      'jobs_runs_total',
    ]);
  });

  it.each([
    [1, 'retry'],
    [3, 'exhausted'],
  ])('counts a failed run %i of 3 as %s', async (attempts, result) => {
    // Act
    const failed = run(attempts, 2, () => Promise.reject(new Error('boom')));

    // Assert
    await expect(failed).rejects.toThrow('boom');
    expect(results()).toEqual([{ queue: 'dispatch', result }]);
  });

  it('runs the job and keeps its own error when the meter fails', async () => {
    // Arrange
    meterFails = true;
    let ran = false;

    // Act
    const done = run(1, 0, () => {
      ran = true;
      return Promise.reject(new Error('boom'));
    });

    // Assert
    await expect(done).rejects.toThrow('boom');
    expect(ran).toBe(true);
  });

  it('runs a job queued before the envelope existed', async () => {
    // Act
    await run(1, 0, () => Promise.resolve(), { jobId: 'old' });

    // Assert
    expect(spans[0]?.links).toEqual([]);
  });
});

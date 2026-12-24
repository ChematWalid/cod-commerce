import { type MeterProvider, metrics } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { OtelImportSignals } from '../../infrastructure/job-signals';

const added: { name: string; value: number; labels?: unknown }[] = [];
let broken = false;

beforeAll(() => {
  const instrument = (name: string) => {
    const push = (value: number, labels?: unknown) => {
      if (broken) throw new Error('exporter down');
      added.push({ name, value, labels });
    };
    return { add: push, record: push };
  };
  metrics.setGlobalMeterProvider({
    getMeter: () => ({ createCounter: instrument, createHistogram: instrument }),
  } as unknown as MeterProvider);
});

beforeEach(() => {
  added.length = 0;
  broken = false;
  vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);
});

const JOB = { jobId: 'cim-1', kind: 'product-import' };

describe('OtelImportSignals', () => {
  it('counts the job and its rows, and times the run', async () => {
    // Arrange
    const signals = new OtelImportSignals();

    // Act
    await signals.run(JOB.kind, () => Promise.resolve());
    signals.ended(JOB, { outcome: 'done', rows: { created: 2 } });

    // Assert
    expect(added.map((point) => point.name)).toContain('catalog_import_duration_seconds');
    expect(added).toContainEqual({
      name: 'catalog_import_jobs_total',
      value: 1,
      labels: { kind: 'import', outcome: 'done' },
    });
    expect(added).toContainEqual({
      name: 'catalog_import_rows_total',
      value: 2,
      labels: { kind: 'import', result: 'created' },
    });
  });

  it("does not count another plugin's kind", () => {
    // Act
    new OtelImportSignals().dropped({ jobId: 'oex-1', kind: 'order-export' }, 'row-gone');

    // Assert
    expect(added).toEqual([]);
  });

  it('starts every series at 0', () => {
    // Act
    new OtelImportSignals().onApplicationBootstrap();

    // Assert
    expect(added.every((point) => point.value === 0)).toBe(true);
    expect(added).toContainEqual({
      name: 'catalog_import_jobs_total',
      value: 0,
      labels: { kind: 'export', outcome: 'failed' },
    });
  });

  it('keeps a failing recorder away from the work', async () => {
    // Arrange
    broken = true;
    const signals = new OtelImportSignals();

    // Act / Assert
    await expect(signals.run(JOB.kind, () => Promise.resolve(1))).resolves.toBe(1);
    expect(() => {
      signals.ended(JOB, { outcome: 'failed' });
    }).not.toThrow();
  });
});

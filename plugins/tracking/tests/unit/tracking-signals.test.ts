import { TRACKING_ERROR_CODES as C } from '@cod/shared';
import type { Attributes, Meter } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { TRACKING_METRICS as M } from '../../domain/constants';
import { TrackingRefusalError } from '../../domain/errors';
import { OtelTrackingSignals } from '../../infrastructure/tracking.signals';

const EVENT = { businessId: '9', parcelId: '5', source: 'carrier' } as const;

/** The real signals on an in-memory meter whose clock moves two seconds between reads. */
function recording() {
  const recorded: [string, number, Attributes][] = [];
  const instrument = (name: string) => {
    const push = (value: number, attributes: Attributes = {}): void => {
      recorded.push([name, value, attributes]);
    };
    return { add: push, record: push };
  };
  const meter = { createCounter: instrument, createHistogram: instrument } as unknown as Meter;
  let clock = 0;
  const signals = new OtelTrackingSignals(
    () => meter,
    () => (clock += 2_000),
  );
  const of = (name: string) =>
    recorded.filter(([recordedName]) => recordedName === name).map(([, value, on]) => [on, value]);
  return { signals, of };
}

const lines: { event: string }[] = [];
beforeEach(() => {
  lines.length = 0;
  for (const level of ['info', 'warn', 'error'] as const) {
    vi.spyOn(Logger, level).mockImplementation((line: string) => {
      lines.push(JSON.parse(line) as { event: string });
    });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('tracking signals', () => {
  it('counts and times each applied event, and logs a failed or a late one', async () => {
    const { signals, of } = recording();

    await signals.applying(EVENT, () => Promise.resolve('after-terminal'));
    await expect(signals.applying(EVENT, () => Promise.reject(new Error('db')))).rejects.toThrow('db');

    expect(of(M.events)).toEqual([
      [{ source: 'carrier', outcome: 'after-terminal' }, 1],
      [{ source: 'carrier', outcome: 'failed' }, 1],
    ]);
    expect(of(M.applyDuration)).toEqual([
      [{}, 2],
      [{}, 2],
    ]);
    expect(lines.map(({ event }) => event)).toEqual(['parcel.event.after_terminal', 'parcel.event.failed']);
  });

  it('counts lost parcels, and the orders a correction could not reopen, which it names', () => {
    const { signals, of } = recording();

    signals.start();
    signals.markedLost();
    signals.orderNotReopened({ businessId: '9', codOrderId: '900' });

    expect(of(M.lost)).toEqual([[{}, 1]]);
    expect(of(M.ordersNotReopened)).toEqual([
      [{}, 0],
      [{}, 1],
    ]);
    expect(lines).toEqual([{ event: 'tracking.order-not-reopened', businessId: '9', codOrderId: '900' }]);
  });

  it('logs an undispatch that lost to a delivery, and one that threw', async () => {
    const { signals } = recording();

    await signals.undispatching(EVENT, () => Promise.resolve({ status: 'failed', code: C.PARCEL_FINISHED }));
    await expect(signals.undispatching(EVENT, () => Promise.reject(new Error('db')))).rejects.toThrow('db');

    expect(lines.map(({ event }) => event)).toEqual(['parcel.undispatch.conflict', 'parcel.undispatch.failed']);
  });

  it('counts label requests and jobs as queued, printed, refused or failed, and times the drawing', async () => {
    const { signals, of } = recording();

    await signals.labelling('queued', () => Promise.resolve());
    await signals.labelling('printed', () => signals.rendering(() => Promise.resolve('pdf')));
    await expect(
      signals.labelling('queued', () => Promise.reject(new TrackingRefusalError(C.NOT_FOUND))),
    ).rejects.toThrow();
    await expect(signals.labelling('printed', () => Promise.reject(new Error('s3')))).rejects.toThrow();

    expect(of(M.labels).map(([on]) => on)).toEqual([
      { outcome: 'queued' },
      { outcome: 'printed' },
      { outcome: 'refused' },
      { outcome: 'failed' },
    ]);
    expect(of(M.labelRenderDuration)).toEqual([[{}, 2]]);
    expect(lines.map(({ event }) => event)).toEqual(['parcel.labels.failed']);
  });

  it('starts the failed label series at zero, and logs a refused job with its code', async () => {
    const { signals, of } = recording();

    signals.start();
    await expect(
      signals.labelling('printed', () => Promise.reject(new TrackingRefusalError(C.NOT_FOUND))),
    ).rejects.toThrow();

    expect(of(M.labels)).toEqual([
      [{ outcome: 'failed' }, 0],
      [{ outcome: 'refused' }, 1],
    ]);
    expect(lines).toEqual([{ event: 'parcel.labels.refused', code: C.NOT_FOUND }]);
  });

  it('counts a job whose labels are all missing for an outage as failed, for the alert', async () => {
    const { signals, of } = recording();

    await expect(
      signals.labelling('printed', () => Promise.reject(new TrackingRefusalError(C.LABELS_FAILED))),
    ).rejects.toThrow();

    expect(of(M.labels)).toEqual([[{ outcome: 'failed' }, 1]]);
    expect(lines.map(({ event }) => event)).toEqual(['parcel.labels.failed']);
  });

  it('counts a label job whose worker was lost as failed, naming it in the log', () => {
    const { signals, of } = recording();

    signals.labelJobGivenUp({ businessId: '9', jobId: '41' });

    expect(of(M.labels)).toEqual([[{ outcome: 'failed' }, 1]]);
    expect(lines).toEqual([{ event: 'parcel.labels.given_up', businessId: '9', jobId: '41' }]);
  });

  it('counts the label files deleted by age and those that could not be, naming the job in the log', () => {
    const { signals, of } = recording();

    signals.labelsExpired(3);
    signals.labelsExpired(0);
    signals.labelExpiryFailed({ businessId: '9', jobId: '7' }, new TypeError('s3'));

    expect(of(M.labels)).toEqual([
      [{ outcome: 'expired' }, 3],
      [{ outcome: 'expiry-failed' }, 1],
    ]);
    expect(lines).toEqual([
      { event: 'parcel.labels.expiry_failed', businessId: '9', jobId: '7', errorClass: 'TypeError' },
    ]);
  });

  it('counts parcels marked late by stage, and nothing for none', () => {
    const { signals, of } = recording();

    signals.flagged('in-desk', 3);
    signals.flagged('in-transit', 0);

    expect(of(M.flaggedLate)).toEqual([[{ stage: 'in-desk' }, 3]]);
  });

  it('counts the ends taken from the history, and names a parcel whose history tells none', () => {
    const { signals, of } = recording();
    const parcel = { businessId: '9', parcelId: '5' };

    signals.endFromHistory(parcel, 'recorded');
    signals.endFromHistory(parcel, 'unknown');

    expect(of(M.endsFromHistory)).toEqual([
      [{ outcome: 'recorded' }, 1],
      [{ outcome: 'unknown' }, 1],
    ]);
    expect(lines).toEqual([{ event: 'parcel.end.unknown', ...parcel }]);
  });

  it('adds a request settled here to the parcel request counter', () => {
    const { signals, of } = recording();

    signals.settledInline({ kind: 'undispatch', codOrderId: '1', status: 'done' });
    signals.settledInline({ kind: 'close-order', codOrderId: '1', status: 'refused', code: C.ORDER_NOT_CLOSABLE });

    expect(of(M.parcelActions)).toEqual([
      [{ kind: 'undispatch', outcome: 'done', reason: 'none' }, 1],
      [{ kind: 'close-order', outcome: 'refused', reason: C.ORDER_NOT_CLOSABLE }, 1],
    ]);
  });
});

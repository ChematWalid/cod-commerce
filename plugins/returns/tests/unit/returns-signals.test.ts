import { RequestTenantScope } from '@cod/plugin-tenancy';
import { ACCEPTANCE_ERROR_CODES as A, RETURN_ERROR_CODES as C } from '@cod/shared';
import { type Attributes, type Meter, metrics } from '@opentelemetry/api';
import { type EventBus, Logger, type RequestContext, type VendureEvent } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { RETURNS_METRICS as M } from '../../domain/constants';
import { ReturnRefusalError } from '../../domain/errors';
import type { ReturnRecord } from '../../domain/ports/returns-store.port';
import { ReturnsSignals } from '../../infrastructure/returns.signals';

vi.mock('@cod/plugin-tenancy', async (original) => ({
  ...(await original<object>()),
  tenantOf: () => ({ businessId: '9' }),
}));

const CTX = {} as RequestContext;
const SCOPE = new RequestTenantScope(CTX, '9' as never);
const RECORD = { id: '4', codOrderId: '5', exchangeOrderId: '6', kind: 'exchange' } as ReturnRecord;
const UNITS = { restock: 2, damaged: 1, missing: 0 };

const recorded: [string, number, Attributes][] = [];
const lines: Record<string, unknown>[] = [];
const of = (name: string) =>
  recorded.filter(([recordedName]) => recordedName === name).map(([, value, on]) => [on, value]);

/** The real signals on an in-memory meter and a bus that delivers at once, its boot records dropped. */
function booted(): ReturnsSignals {
  const handlers: [unknown, (event: VendureEvent) => void][] = [];
  const events = {
    ofType: (type: unknown) => ({
      subscribe: (handle: (event: VendureEvent) => void) => handlers.push([type, handle]),
    }),
    publish: (event: VendureEvent) => {
      for (const [type, handle] of handlers) if (type === event.constructor) handle(event);
      return Promise.resolve();
    },
  } as unknown as EventBus;
  const signals = new ReturnsSignals(events);
  signals.onApplicationBootstrap();
  recorded.length = 0;
  return signals;
}

beforeEach(() => {
  recorded.length = 0;
  lines.length = 0;
  const instrument = (name: string) => {
    const push = (value: number, on: Attributes = {}): void => {
      recorded.push([name, value, on]);
    };
    return { add: push, record: push };
  };
  const meter = { createCounter: instrument, createHistogram: instrument } as unknown as Meter;
  vi.spyOn(metrics, 'getMeter').mockReturnValue(meter);
  for (const level of ['info', 'warn', 'error'] as const) {
    vi.spyOn(Logger, level).mockImplementation((line: string) => {
      lines.push(JSON.parse(line) as Record<string, unknown>);
    });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('returns signals', () => {
  it('starts the alerted series at zero', () => {
    const signals = booted();

    signals.onApplicationBootstrap();

    expect(of(M.conflicts)).toEqual([[{}, 0]]);
    expect(of(M.stockFailures)).toEqual([
      [{ move: 'processed' }, 0],
      [{ move: 'reversed' }, 0],
    ]);
    expect(of(M.acceptances)).toEqual(
      ['record', 'correct', 'undo'].map((action) => [{ action, outcome: 'failed' }, 0]),
    );
    expect(of(M.arrivedFirst)).toEqual(['paid', 'refused'].map((first) => [{ first, outcome: 'failed' }, 0]));
    expect(of(M.processed)).toHaveLength(10);
    expect(of(M.processed).every(([, value]) => value === 0)).toBe(true);
    expect(of(M.opened)).toEqual(
      ['undelivered', 'after-delivery', 'exchange', 'refused'].map((kind) => [{ kind, outcome: 'failed' }, 0]),
    );
  });

  it('counts each processed request, and the units of the ones that went through', () => {
    const signals = booted();
    const done = { outcome: 'ok', codOrderId: '5', kind: 'undelivered', units: UNITS } as const;

    signals.settled(CTX, '4', 'single', done);
    signals.settled(CTX, '4', 'bulk', { outcome: 'refused', code: C.NOT_RETURNED, kind: 'exchange' });
    signals.settled(CTX, '4', 'bulk', { outcome: 'failed', errorClass: 'Error' });

    expect(of(M.processed)).toEqual([
      [{ mode: 'single', kind: 'undelivered', outcome: 'ok' }, 1],
      [{ mode: 'bulk', kind: 'exchange', outcome: 'refused' }, 1],
      [{ mode: 'bulk', kind: 'unknown', outcome: 'failed' }, 1],
    ]);
    expect(of(M.units)).toEqual([
      [{ result: 'restock' }, 2],
      [{ result: 'damaged' }, 1],
    ]);
  });

  it('counts each request to say what a buyer kept, by action and outcome', () => {
    const signals = booted();

    signals.acceptanceEnded(CTX, '5', 'record', { outcome: 'ok', acceptanceId: '7', refusedUnits: 1 });
    signals.acceptanceEnded(CTX, '5', 'record', { outcome: 'unchanged', acceptanceId: '7', refusedUnits: 0 });
    signals.acceptanceEnded(CTX, '5', 'undo', { outcome: 'refused', code: A.CHANGED });

    expect(of(M.acceptances)).toEqual([
      [{ action: 'record', outcome: 'ok' }, 1],
      [{ action: 'record', outcome: 'unchanged' }, 1],
      [{ action: 'undo', outcome: 'refused' }, 1],
    ]);
  });

  it('counts and logs each request to say which unit arrived, by choice and outcome', () => {
    const signals = booted();

    signals.arrivedFirstEnded(CTX, '4', 'paid', { outcome: 'ok', codOrderId: '5', variantId: '7' });
    signals.arrivedFirstEnded(CTX, '4', 'refused', { outcome: 'refused', code: C.NOTHING_TO_CHOOSE });

    expect(of(M.arrivedFirst)).toEqual([
      [{ first: 'paid', outcome: 'ok' }, 1],
      [{ first: 'refused', outcome: 'refused' }, 1],
    ]);
    const facts = { businessId: '9', returnId: '4' };
    expect(lines).toEqual([
      { event: 'returns.arrived_first_chosen', ...facts, first: 'paid', codOrderId: '5', variantId: '7' },
      { event: 'returns.arrived_first_refused', ...facts, first: 'refused', code: C.NOTHING_TO_CHOOSE },
    ]);
  });

  it('times a request by how it ended', async () => {
    const signals = booted();
    vi.spyOn(Date, 'now').mockReturnValueOnce(0).mockReturnValueOnce(2_000).mockReturnValueOnce(0).mockReturnValue(500);

    await signals.processing(() => Promise.resolve());
    const refused = signals.processing(() => Promise.reject(new ReturnRefusalError(C.NOT_FOUND)));
    await expect(refused).rejects.toThrow();

    expect(of(M.processDuration)).toEqual([
      [{ outcome: 'ok' }, 2],
      [{ outcome: 'refused' }, 0.5],
    ]);
  });

  it('counts each exchange request, a placed one as ok', () => {
    const signals = booted();

    signals.exchangeEnded(CTX, '5', { outcome: 'placed', exchangeOrderId: '6' });
    signals.exchangeEnded(CTX, '5', { outcome: 'refused', code: C.NOT_FOUND });
    signals.exchangeEnded(CTX, '5', { outcome: 'failed', errorClass: 'Error' });

    expect(of(M.exchanges).map(([on]) => on)).toEqual([
      { outcome: 'ok' },
      { outcome: 'refused' },
      { outcome: 'failed' },
    ]);
  });

  it('counts an opened return, and one that could not be', async () => {
    const signals = booted();

    await signals.opened(SCOPE, RECORD);
    signals.openFailed({ codOrderId: '5', kind: 'undelivered', outcome: 'failed', errorClass: 'Error' });
    signals.openFailed({ codOrderId: '5', kind: 'after-delivery', outcome: 'refused', code: C.NOT_DELIVERED });

    expect(of(M.opened).map(([on]) => on)).toEqual([
      { kind: 'exchange', outcome: 'ok' },
      { kind: 'undelivered', outcome: 'failed' },
      { kind: 'after-delivery', outcome: 'refused' },
    ]);
    expect(lines.map(({ event }) => event)).toEqual(['returns.opened', 'returns.open.failed', 'returns.open.refused']);
  });

  it('counts a conflict once, without a label', async () => {
    const signals = booted();

    await signals.conflicted(SCOPE, RECORD);

    expect(of(M.conflicts)).toEqual([[{}, 1]]);
  });

  it('counts stock that could not move once, and names each return without what the error says', () => {
    const signals = booted();
    const goods = ['4', '7'].map((returnId) => ({ returnId, codOrderId: '5', storeId: '2', at: new Date(0) }));
    const error = Object.assign(new TypeError('phone 0550'), { code: '23505' });

    signals.stockFailed(SCOPE, 'reversed', goods, error);

    expect(of(M.stockFailures)).toEqual([[{ move: 'reversed' }, 1]]);
    const facts = { event: 'returns.stock.failed', businessId: '9', codOrderId: '5', move: 'reversed' };
    const fault = { errorClass: 'TypeError', sqlState: '23505' };
    expect(lines).toEqual([
      { ...facts, returnId: '4', ...fault },
      { ...facts, returnId: '7', ...fault },
    ]);
  });

  it('logs ids, codes and counts only', async () => {
    const signals = booted();
    const record = { ...RECORD, notes: 'broken', phone: '0550', clientName: 'Sara', trackingNumber: 'YAL-1' };

    await signals.opened(SCOPE, record);
    await signals.conflicted(SCOPE, record);
    signals.skipped(SCOPE, '5', 'nothing-left');

    const keys = new Set(lines.flatMap((line) => Object.keys(line)));
    expect([...keys].sort()).toEqual(
      ['businessId', 'codOrderId', 'code', 'event', 'exchangeOrderId', 'kind', 'returnId'].sort(),
    );
  });

  it('never lets a failing meter reach the caller', () => {
    vi.spyOn(metrics, 'getMeter').mockImplementation(() => {
      throw new Error('meter');
    });
    const signals = booted();

    expect(() => {
      signals.exchangeEnded(CTX, '5', { outcome: 'placed', exchangeOrderId: '6' });
    }).not.toThrow();
  });
});

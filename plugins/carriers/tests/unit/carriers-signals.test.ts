import { CarrierNoAnswerError, CarrierUnavailableError } from '@cod/shared';
import type { Attributes, Meter } from '@opentelemetry/api';
import { Logger } from '@vendure/core';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { CARRIERS_METRICS as M } from '../../domain/constants';
import type { CarrierCallOutcome } from '../../domain/ports/carrier-call.port';
import { OtelCarrierSignals } from '../../infrastructure/carriers.signals';

interface Recorded {
  readonly name: string;
  readonly value: number;
  readonly attributes: Attributes;
}

const ASKED_AT = new Date('2026-12-22T10:00:00.000Z');
const PARCEL = { parcelId: '5', businessId: '9', carrierAccountId: '7', system: 'private_courier', askedAt: ASKED_AT };
const CALL = { businessId: '9', accountId: '7', system: 'private_courier' };

/** The real signals on an in-memory meter, four seconds after the dispatch was asked. */
function recordingSignals(): { signals: OtelCarrierSignals; recorded: Recorded[] } {
  const recorded: Recorded[] = [];
  const instrument = (name: string) => {
    const push = (value: number, attributes: Attributes = {}): void => {
      recorded.push({ name, value, attributes });
    };
    return { add: push, record: push };
  };
  const meter = { createCounter: instrument, createHistogram: instrument } as unknown as Meter;
  return {
    signals: new OtelCarrierSignals(
      () => meter,
      () => ASKED_AT.getTime() + 4_000,
    ),
    recorded,
  };
}

const of = (recorded: readonly Recorded[], name: string): [Attributes, number][] =>
  recorded.filter((entry) => entry.name === name).map(({ attributes, value }) => [attributes, value]);

const lines: unknown[] = [];
beforeEach(() => {
  lines.length = 0;
  for (const level of ['verbose', 'info', 'warn', 'error'] as const) {
    vi.spyOn(Logger, level).mockImplementation((line: string) => {
      lines.push(JSON.parse(line));
    });
  }
});
afterEach(() => {
  vi.restoreAllMocks();
});

describe('carriers signals', () => {
  it('starts the takeover fault series at zero and counts a fault', () => {
    const { signals, recorded } = recordingSignals();
    const series = { carrier_system: 'unknown', result: 'faulted' };

    signals.start([]);
    signals.takeoverFaulted({ parcelId: '5', businessId: '9', error: 'Error' });

    expect(of(recorded, M.takeovers)).toEqual([
      [series, 0],
      [series, 1],
    ]);
  });

  it('counts an ended parcel request by kind, outcome and reason', () => {
    const { signals, recorded } = recordingSignals();
    const action = { id: '1', parcelId: '5', carrierAccountId: '7', businessId: '9', kind: 'undispatch' } as const;

    signals.actionEnded({ ...action, status: 'done' });
    signals.actionEnded({ ...action, status: 'failed', code: 'tracking.parcel-finished' });

    expect(of(recorded, M.parcelActions)).toEqual([
      [{ kind: 'undispatch', outcome: 'done', reason: 'none' }, 1],
      [{ kind: 'undispatch', outcome: 'failed', reason: 'tracking.parcel-finished' }, 1],
    ]);
  });

  it('counts a dispatched and a failed parcel by system, result and reason, and times both from the POST', () => {
    const { signals, recorded } = recordingSignals();

    signals.succeeded({ ...PARCEL, heldIn: null });
    signals.failed({ ...PARCEL, reason: 'carrierNoAnswer' });

    expect(of(recorded, M.attempts)).toEqual([
      [{ carrier_system: 'private_courier', result: 'succeeded', reason: 'none' }, 1],
      [{ carrier_system: 'private_courier', result: 'failed', reason: 'carrierNoAnswer' }, 1],
    ]);
    expect(of(recorded, M.dispatchDuration)).toEqual([
      [{ carrier_system: 'private_courier' }, 4],
      [{ carrier_system: 'private_courier' }, 4],
    ]);
  });

  it('counts apart, and warns of, a parcel that left for an order an admin kept back', () => {
    const { signals, recorded } = recordingSignals();

    signals.succeeded({ ...PARCEL, heldIn: 'Cancelled' });

    expect(of(recorded, M.attempts)).toEqual([
      [{ carrier_system: 'private_courier', result: 'succeeded', reason: 'orderNotShipped' }, 1],
    ]);
    expect(lines).toMatchObject([
      { event: 'carriers.dispatch.order_not_shipped', heldIn: 'Cancelled', parcelId: PARCEL.parcelId },
    ]);
  });

  it('counts a preflight refusal by reason only', () => {
    const { signals, recorded } = recordingSignals();

    signals.preflightRefused({ businessId: '9', reason: 'wrongPhone' });

    expect(of(recorded, M.preflightFailures)).toEqual([[{ reason: 'wrongPhone' }, 1]]);
  });

  it('counts an account change by action and system', () => {
    const { signals, recorded } = recordingSignals();

    signals.accountChanged({ action: 'connected', system: 'private_courier' });

    expect(of(recorded, M.accountsChanged)).toEqual([[{ action: 'connected', carrier_system: 'private_courier' }, 1]]);
  });

  it.each<[string, () => Promise<CarrierCallOutcome>]>([
    ['ok', () => Promise.resolve({ ok: true as const })],
    ['rate_limited', () => Promise.resolve({ ok: false as const, failure: { kind: 'rate_limited' } })],
  ])('times a carrier call that answered %s', async (result, work) => {
    const { signals, recorded } = recordingSignals();

    await signals.calling('private_courier', work);

    expect(of(recorded, M.callDuration).map(([labels]) => labels)).toEqual([
      { carrier_system: 'private_courier', result },
    ]);
  });

  it.each([
    ['unavailable', new CarrierUnavailableError()],
    ['no_answer', new CarrierNoAnswerError()],
    ['no_answer', new Error('synthetic')],
  ])('times a carrier call that threw as %s and rethrows', async (result, error) => {
    const { signals, recorded } = recordingSignals();

    await expect(signals.calling('private_courier', () => Promise.reject(error))).rejects.toBe(error);

    expect(of(recorded, M.callDuration).map(([labels]) => labels['result'])).toEqual([result]);
  });

  it('logs the breaker and a refused sign-in with ids and codes only', () => {
    const { signals } = recordingSignals();

    signals.breakerOpen(CALL);
    signals.authFailed(CALL);

    expect(lines).toEqual([
      { event: 'carriers.breaker.open', ...CALL },
      { event: 'carriers.account.auth_failed', ...CALL },
    ]);
  });

  it('logs a yes it could not save as an error, with the ids to find the parcel by', () => {
    const { signals } = recordingSignals();
    const lost = { businessId: '9', parcelId: '5', carrierAccountId: '7', reference: '5' };

    signals.answerUnsaved(lost);

    expect(lines).toEqual([{ event: 'carriers.dispatch.answer_unsaved', ...lost }]);
  });

  it('never lets a throwing meter reach the caller', () => {
    const meter = {
      createCounter: () => {
        throw new TypeError('meter broke');
      },
    } as unknown as Meter;

    expect(() => {
      new OtelCarrierSignals(() => meter).succeeded({ ...PARCEL, heldIn: null });
    }).not.toThrow();
    expect(lines).toContainEqual({ event: 'carriers.signals.failed', errorClass: 'TypeError' });
  });
});

describe('carriers signals of a takeover (issue 662)', () => {
  it('starts the alerted series at zero, one of each carrier for a parcel no order follows', () => {
    const { signals, recorded } = recordingSignals();

    signals.start(['yalidine', 'zr-express']);

    expect(of(recorded, M.takeovers)).toEqual([
      [{ carrier_system: 'unknown', result: 'faulted' }, 0],
      [{ carrier_system: 'yalidine', result: 'not_adopted' }, 0],
      [{ carrier_system: 'zr-express', result: 'not_adopted' }, 0],
    ]);
  });

  it('counts a parcel found at a carrier, by system and result', () => {
    const { signals, recorded } = recordingSignals();
    const ref = { parcelId: '5', businessId: '9', system: 'yalidine' };
    const taken = { ...ref, carrierAccountId: '7', heldIn: null };

    signals.takenOver({ ...taken, outdated: false });
    signals.takenOver({ ...taken, outdated: true });
    const codOrderId = '1001';
    for (const result of ['none', 'not_adopted', 'member', 'handled_by_hand'] as const)
      signals.doubtEnded({ ...ref, codOrderId, result });
    signals.doubtEnded({ ...ref, codOrderId, result: 'own_order', ownOrderId: '2001' });

    expect(of(recorded, M.takeovers).map(([attributes]) => attributes['result'])).toEqual([
      'taken',
      'taken_outdated',
      'none',
      'not_adopted',
      'member',
      'handled_by_hand',
      'own_order',
    ]);
    expect(lines.at(-1)).toMatchObject({ result: 'own_order', codOrderId, ownOrderId: '2001' });
    expect(lines.at(-4)).toEqual({ event: 'carriers.doubt.ended', ...ref, codOrderId, result: 'not_adopted' });
  });
});

describe('carriers signals of a location that lacks units', () => {
  it('counts the refusal before a parcel and the one after it, and no other reason', () => {
    const { signals, recorded } = recordingSignals();

    signals.preflightRefused({ businessId: '9', reason: 'locationShort' });
    signals.failed({ ...PARCEL, reason: 'locationShort' });
    signals.failed({ ...PARCEL, reason: 'stockShort' });

    expect(of(recorded, M.locationShort)).toEqual([
      [{}, 1],
      [{}, 1],
    ]);
  });
});

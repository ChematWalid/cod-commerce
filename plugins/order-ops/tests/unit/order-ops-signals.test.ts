import { Logger } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';
import type { MoveSignal } from '../../domain/ports/order-signals.port';
import { countsOf, loggedEvents, recordingSignals } from '../fakes/recording-order-signals';

const LABEL_KEYS = new Set([
  'outcome',
  'kind',
  'op',
  'source',
  'from',
  'to',
  'actor',
  'kind',
  'reason_group',
  'check',
  'result',
  'action',
  'direction',
]);
const move = (over: Partial<MoveSignal> = {}): MoveSignal => ({
  from: 'Pending',
  to: 'Confirmed',
  actorKind: 'staff',
  firstConfirm: true,
  cancelGroup: 'none',
  cancelSource: 'staff',
  ...over,
});

describe('order flow signals (issue 507)', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('counts an edit once per kind with its outcome, and its time once', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.editEnded({ outcome: 'ok', kinds: ['items', 'buyer'], seconds: 0.4, drift: null, upsellSwitch: false });

    // Assert
    expect(countsOf(recorded, M.edits)).toEqual([
      [{ outcome: 'ok', kind: 'items' }, 1],
      [{ outcome: 'ok', kind: 'buyer' }, 1],
    ]);
    expect(countsOf(recorded, M.editDuration)).toEqual([[{ outcome: 'ok' }, 0.4]]);
    expect(countsOf(recorded, M.reprices)).toEqual([]);
  });

  it('counts a refused edit with kind none and logs the outcome without values', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    signals.editEnded({
      outcome: 'refused:order-ops.order-not-editable',
      kinds: [],
      seconds: 0.1,
      drift: null,
      upsellSwitch: false,
    });

    // Assert
    expect(countsOf(recorded, M.edits)).toEqual([
      [{ outcome: 'refused:order-ops.order-not-editable', kind: 'none' }, 1],
    ]);
    expect(loggedEvents(warn)).toEqual([
      { event: 'order_ops.edit.refused', outcome: 'refused:order-ops.order-not-editable' },
    ]);
  });

  it.each([
    [0, 'ok', 'same', [[{}, 0]]],
    [300, 'ok', 'changed', [[{}, 300]]],
    [300, 'stale_409', 'stale_409', [[{}, 300]]],
    ['no_price_today' as const, 'ok', 'no_price_today', []],
    ['no_price_today' as const, 'stale_409', 'stale_409', []],
  ])('counts a re-price of drift %s ending %s as %s and records %j', (drift, outcome, repriced, drifts) => {
    // Arrange
    const { signals, recorded } = recordingSignals();
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    signals.editEnded({ outcome, kinds: ['items'], seconds: 0.2, drift, upsellSwitch: false });

    // Assert
    expect(countsOf(recorded, M.reprices)).toEqual([[{ outcome: repriced }, 1]]);
    expect(countsOf(recorded, M.repriceDrift)).toEqual(drifts);
  });

  it('logs a drifted re-price by its amount only', () => {
    // Arrange
    const { signals } = recordingSignals();
    const warn = vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Act
    signals.editEnded({ outcome: 'ok', kinds: ['items'], seconds: 0.2, drift: 300, upsellSwitch: false });

    // Assert
    expect(loggedEvents(warn)).toEqual([{ event: 'order_ops.reprice.drift', driftDzd: 300 }]);
  });

  it('counts the upsell switch by the outcome of its edit', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.editEnded({ outcome: 'ok', kinds: ['items'], seconds: 0.2, drift: 0, upsellSwitch: true });

    // Assert
    expect(countsOf(recorded, M.upsellSwitches)).toEqual([[{ outcome: 'ok' }, 1]]);
  });

  it('logs an unexpected edit failure by its error class, never its message', () => {
    // Arrange
    const { signals } = recordingSignals();
    const error = vi.spyOn(Logger, 'error').mockImplementation(() => undefined);

    // Act
    signals.editEnded({
      outcome: 'error',
      kinds: [],
      seconds: 0.1,
      drift: null,
      upsellSwitch: false,
      error: new TypeError('phone +213555123456 failed'),
    });

    // Assert
    expect(loggedEvents(error)).toEqual([{ event: 'order_ops.edit.failed', errorClass: 'TypeError' }]);
  });

  it('counts manual discounts by operation and outcome', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.discountEnded('add', { outcome: 'ok' });
    signals.discountEnded('remove', { outcome: 'refused:order-ops.manual-discount-not-found' });
    vi.spyOn(Logger, 'warn').mockImplementation(() => undefined);

    // Assert
    expect(countsOf(recorded, M.manualDiscounts)).toEqual([
      [{ op: 'add', outcome: 'ok' }, 1],
      [{ op: 'remove', outcome: 'refused:order-ops.manual-discount-not-found' }, 1],
    ]);
  });

  it('counts the option lists served by outcome', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.upsellOptionsEnded({ outcome: 'ok' });
    signals.upsellOptionsEnded({ outcome: 'unavailable' });

    // Assert
    expect(countsOf(recorded, M.upsellOptions)).toEqual([
      [{ outcome: 'ok' }, 1],
      [{ outcome: 'unavailable' }, 1],
    ]);
  });

  it('counts and times dashboard placements by source, and logs a replay', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();
    const info = vi.spyOn(Logger, 'info').mockImplementation(() => undefined);

    // Act
    signals.placementEnded('create', { outcome: 'ok' }, 0.3);
    signals.placementEnded('duplicate', { outcome: 'replay' }, 0.05);

    // Assert
    expect(countsOf(recorded, M.dashboardOrders)).toEqual([
      [{ source: 'create', outcome: 'ok' }, 1],
      [{ source: 'duplicate', outcome: 'replay' }, 1],
    ]);
    expect(countsOf(recorded, M.placementDuration)).toEqual([
      [{ source: 'create', outcome: 'ok' }, 0.3],
      [{ source: 'duplicate', outcome: 'replay' }, 0.05],
    ]);
    expect(loggedEvents(info)).toEqual([{ event: 'order_ops.placement.replayed', source: 'duplicate' }]);
  });

  it('counts a move by states and actor, a first confirm apart from a repeat', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.moved(move());
    signals.moved(move({ from: 'Pending', actorKind: 'system', firstConfirm: false }));

    // Assert
    expect(countsOf(recorded, M.transitions)).toEqual([
      [{ from: 'Pending', to: 'Confirmed', actor: 'staff' }, 1],
      [{ from: 'Pending', to: 'Confirmed', actor: 'system' }, 1],
    ]);
    expect(countsOf(recorded, M.confirms)).toEqual([
      [{ kind: 'first' }, 1],
      [{ kind: 'repeat' }, 1],
    ]);
  });

  it('counts a cancel by reason group and source, and a restore', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.moved(move({ to: 'Cancelled', cancelGroup: 'no_answer', cancelSource: 'staff' }));
    signals.moved(move({ from: 'Cancelled', to: 'Pending' }));

    // Assert
    expect(countsOf(recorded, M.cancels)).toEqual([[{ reason_group: 'no_answer', source: 'staff' }, 1]]);
    expect(countsOf(recorded, M.restores)).toEqual([[{}, 1]]);
  });

  it('counts the offer and code uses a cancel gave back and a restore took again, and nothing for none', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.usesMoved('released', 2, 1);
    signals.usesMoved('retaken', 1, 0);

    // Assert
    expect(countsOf(recorded, M.usesMoved)).toEqual([
      [{ direction: 'released', kind: 'offer' }, 2],
      [{ direction: 'released', kind: 'code' }, 1],
      [{ direction: 'retaken', kind: 'offer' }, 1],
    ]);
  });

  it('counts each pre-confirm answer by check and result', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.preConfirmed('stock', 'ok');
    signals.preConfirmed('stock', 'failed');

    // Assert
    expect(countsOf(recorded, M.preConfirm)).toEqual([
      [{ check: 'stock', result: 'ok' }, 1],
      [{ check: 'stock', result: 'failed' }, 1],
    ]);
  });

  it('times an action by its name and whether it worked', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.actionEnded('orders.confirm', true, 0.2);
    signals.actionEnded('orders.cancel', false, 0.9);

    // Assert
    expect(countsOf(recorded, M.actionDuration)).toEqual([
      [{ action: 'orders.confirm', outcome: 'ok' }, 0.2],
      [{ action: 'orders.cancel', outcome: 'error' }, 0.9],
    ]);
  });

  it('labels with closed keys only: no id, phone or name', () => {
    // Arrange
    const { signals, recorded } = recordingSignals();

    // Act
    signals.editEnded({ outcome: 'ok', kinds: ['items'], seconds: 0.1, drift: 0, upsellSwitch: true });
    signals.moved(move({ to: 'Cancelled', cancelGroup: 'custom' }));
    signals.placementEnded('create', { outcome: 'ok' }, 0.1);

    // Assert
    for (const { attributes } of recorded) {
      for (const [key, value] of Object.entries(attributes)) {
        expect(LABEL_KEYS.has(key), key).toBe(true);
        expect(String(value)).not.toMatch(/\d{4,}|\+213/);
      }
    }
  });

  it('spans the work and rethrows what it throws', async () => {
    // Arrange
    const { signals } = recordingSignals();

    // Act
    const value = await signals.traced('order_ops.edit', () => Promise.resolve(7));
    const failure = signals.traced('order_ops.edit', () => Promise.reject(new RangeError('x')));

    // Assert
    expect(value).toBe(7);
    await expect(failure).rejects.toBeInstanceOf(RangeError);
  });
});

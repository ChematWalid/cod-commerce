import { toBusinessId } from '@cod/shared';
import type { RequestContext } from '@vendure/core';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller, ActionReachPort } from '../../application/action-caller';
import { OrderEditService } from '../../application/edit/order-edit.service';
import type { ActionStores, StoresHolding } from '../../api/action-stores';
import { OrderEdits } from '../../api/edit/order-edits';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { ORDER_OPS_METRICS as M } from '../../domain/signals/constants';
import { anEditInput, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { countsOf, recordingSignals } from '../fakes/recording-order-signals';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const ctx = {} as RequestContext;
const noReach: ActionReachPort<RequestContext> = { reachOf: () => Promise.resolve(undefined) };

/** `ActionStores` that runs as `caller`, then commits with `commit` (a rejection is a failed commit). */
const storesAs = (caller: ActionCaller, commit: () => Promise<void> = () => Promise.resolve()) =>
  ({
    runWithAny: async (
      _ctx: unknown,
      _permissions: unknown,
      work: (c: ActionCaller, held: StoresHolding) => unknown,
    ) => {
      const result = await work(caller, () => caller.storeIds);
      await commit();
      return result;
    },
  }) as unknown as ActionStores;

describe('order edit signals (issue 507)', () => {
  let ports: InMemoryEditPorts;
  let service: OrderEditService;
  let recording: ReturnType<typeof recordingSignals>;
  const editsAs = (caller: ActionCaller, commit?: () => Promise<void>) =>
    new OrderEdits(service, storesAs(caller, commit), noReach, recording.signals);

  beforeEach(() => {
    const orders = new InMemoryOrders();
    orders.add(A, aPendingOrder('1001', { orderId: '91001' }));
    ports = new InMemoryEditPorts();
    recording = recordingSignals();
    service = new OrderEditService({
      orders,
      projection: ports,
      linked: ports,
      editor: ports,
      repricer: ports,
      discounts: ports,
      timeline: ports,
      publisher: ports,
      ids: ports,
      administrator: { idOf: () => Promise.resolve(42) },
      signals: recording.signals,
    });
  });

  it('counts an edit by outcome and kind, as the upsell switch, with the re-price outcome and drift', async () => {
    // Act
    await editsAs({ scope: A, storeIds: ['1'] }).edit(ctx, '1001', anEditInput(2, 5_100));

    // Assert
    const { recorded } = recording;
    expect(countsOf(recorded, M.edits)).toEqual([[{ outcome: 'ok', kind: 'items' }, 1]]);
    expect(countsOf(recorded, M.upsellSwitches)).toEqual([[{ outcome: 'ok' }, 1]]);
    expect(countsOf(recorded, M.reprices)).toEqual([[{ outcome: 'same' }, 1]]);
    expect(countsOf(recorded, M.repriceDrift)).toEqual([[{}, 0]]);
    expect(countsOf(recorded, M.editDuration)).toHaveLength(1);
  });

  it('counts an edit of an order with no price today apart from one whose price moved', async () => {
    ports.hasPriceToday = false;

    await editsAs({ scope: A, storeIds: ['1'] }).edit(ctx, '1001', anEditInput(2, 5_100));

    expect(countsOf(recording.recorded, M.reprices)).toEqual([[{ outcome: 'no_price_today' }, 1]]);
  });

  it('counts a stale expected total as stale_409 for the edit and its re-price', async () => {
    // Act
    await editsAs({ scope: A, storeIds: ['1'] })
      .edit(ctx, '1001', anEditInput(2, 5_000))
      .catch(() => undefined);

    // Assert
    const { recorded } = recording;
    expect(countsOf(recorded, M.edits)).toEqual([[{ outcome: 'stale_409', kind: 'items' }, 1]]);
    expect(countsOf(recorded, M.reprices)).toEqual([[{ outcome: 'stale_409' }, 1]]);
  });

  it('counts a refused edit with the refusal code and kind none when it fails before the order is read', async () => {
    // Act
    await editsAs({ scope: B, storeIds: ['1'] })
      .edit(ctx, '1001', anEditInput(2, 5_100))
      .catch(() => undefined);

    // Assert
    expect(countsOf(recording.recorded, M.edits)).toEqual([
      [{ outcome: `refused:${C.ORDER_NOT_FOUND}`, kind: 'none' }, 1],
    ]);
  });

  it('counts an edit whose transaction fails to commit as an error, never ok', async () => {
    // Act
    const commitFails = () => Promise.reject(new Error('could not serialize access'));
    await editsAs({ scope: A, storeIds: ['1'] }, commitFails)
      .edit(ctx, '1001', anEditInput(2, 5_100))
      .catch(() => undefined);

    // Assert
    expect(countsOf(recording.recorded, M.edits)).toEqual([[{ outcome: 'error', kind: 'items' }, 1]]);
  });
});

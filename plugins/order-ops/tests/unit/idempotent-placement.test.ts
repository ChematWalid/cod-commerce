import { toBusinessId } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import type { ActionCaller } from '../../application/action-caller';
import { type IdempotentPlacement, placeOnce } from '../../application/idempotent-placement';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { InMemoryRequests } from '../fakes/in-memory-requests';
import { recordingSignals } from '../fakes/recording-order-signals';

const A = { businessId: toBusinessId('1') };
const B = { businessId: toBusinessId('2') };
const KEY = '7b0c3c52-4a8e-4d2f-9b7a-2f1c0e5d6a11';
const BODY = { orderClient: { name: 'Amina B.' }, orderItems: [{ variantId: '7', quantity: 2 }] };

describe('placing a dashboard order once per idempotency key (D4300)', () => {
  let orders: InMemoryOrders;
  let requests: InMemoryRequests;
  let placed: string[];

  /** A placement that adds the next order to the caller's business, as the placer's transaction would. */
  const placement = (caller: ActionCaller, over: Partial<IdempotentPlacement> = {}): IdempotentPlacement => ({
    key: KEY,
    source: 'duplicate',
    target: 'duplicate:1001',
    body: BODY,
    place: () => {
      const id = String(2002 + placed.length);
      placed.push(id);
      orders.add(caller.scope, aPendingOrder(id, { orderNumber: `#0000${id}` }));
      return Promise.resolve({ id, orderNumber: `#0000${id}`, total: 6_100 });
    },
    ...over,
  });
  const run = (caller: ActionCaller, over: Partial<IdempotentPlacement> = {}) =>
    placeOnce({ orders, requests, signals: recordingSignals().signals }, caller, placement(caller, over));

  beforeEach(() => {
    orders = new InMemoryOrders();
    requests = new InMemoryRequests();
    placed = [];
  });

  it('claims the key, places the order and records its id on the claim', async () => {
    // Act
    const answer = await run({ scope: A, storeIds: ['1'] });

    // Assert
    expect(answer).toEqual({ id: '2002', orderNumber: '#00002002', status: 'pending' });
    expect(placed).toEqual(['2002']);
    expect(requests.rows.get(`1:${KEY}`)?.codOrderId).toBe('2002');
  });

  it('answers a replay with the stored order without placing again, the body read in any key order', async () => {
    // Arrange
    const caller = { scope: A, storeIds: ['1'] };
    const first = await run(caller);
    const reordered = { orderItems: [{ quantity: 2, variantId: '7' }], orderClient: { name: 'Amina B.' } };

    // Act
    const replay = await run(caller, { body: reordered });

    // Assert
    expect(replay).toEqual(first);
    expect(placed).toEqual(['2002']);
  });

  it('refuses the same key with another body or another target, placing nothing', async () => {
    // Arrange
    const caller = { scope: A, storeIds: ['1'] };
    await run(caller);

    // Act
    const answers = await Promise.allSettled([
      run(caller, { body: { ...BODY, orderItems: [{ variantId: '7', quantity: 3 }] } }),
      run(caller, { target: 'duplicate:1002' }),
    ]);

    // Assert
    expect(answers).toMatchObject([
      { status: 'rejected', reason: { code: C.IDEMPOTENCY_KEY_REUSED } },
      { status: 'rejected', reason: { code: C.IDEMPOTENCY_KEY_REUSED } },
    ]);
    expect(placed).toEqual(['2002']);
  });

  it('answers not found to a replay whose order the caller cannot reach', async () => {
    // Arrange
    await run({ scope: A, storeIds: ['1'] });
    const assignedOnly = { scope: A, storeIds: ['1'], assigned: { storeIds: ['1'], administratorId: '9' } };

    // Act
    const replay = run(assignedOnly);

    // Assert
    await expect(replay).rejects.toMatchObject({ code: C.ORDER_NOT_FOUND });
    expect(placed).toEqual(['2002']);
  });

  it('answers a conflict, placing nothing, when the key is claimed but has no order yet', async () => {
    // Arrange
    requests.rows.set(`1:${KEY}`, { bodyHash: 'any', codOrderId: null });

    // Act
    const replay = run({ scope: A, storeIds: ['1'] });

    // Assert
    await expect(replay).rejects.toMatchObject({ code: C.IDEMPOTENCY_CLAIM_UNFINISHED });
    expect(placed).toEqual([]);
  });

  it("places a new order for another business's use of the same key", async () => {
    // Arrange
    await run({ scope: A, storeIds: ['1'] });

    // Act
    const other = await run({ scope: B, storeIds: ['1'] });

    // Assert
    expect(other.id).toBe('2003');
    expect(placed).toEqual(['2002', '2003']);
  });
});

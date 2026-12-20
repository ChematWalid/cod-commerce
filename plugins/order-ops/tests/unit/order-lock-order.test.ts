import { ORDER_LOCK_ORDER, type OrderEditPreview, type OrderLock, toBusinessId } from '@cod/shared';
import type { OrderState, RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { OrderEditService } from '../../application/edit/order-edit.service';
import { OrderMergeService } from '../../application/merge/order-merge.service';
import { OrderOpsTransitions } from '../../infrastructure/vendure/order-ops-transitions';
import { anEditableOrder, anEditInput, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { recordingSignals } from '../fakes/recording-order-signals';

const A = { businessId: toBusinessId('1') };
const caller = { scope: A, storeIds: ['1'], discountStoreIds: [] };

/** The locks in the order a flow first took them: taking a lock the transaction already holds never waits. */
const firstTaken = (locks: readonly OrderLock[]): OrderLock[] => [...new Set(locks)];

/** The edit's ports, each write that takes a lock mapped to it. */
const EDIT_LOCKS: Readonly<Record<string, OrderLock>> = {
  lock: 'orderRows',
  uses: 'counters',
  'lock-uses': 'counters',
  vendure: 'stock',
};

async function editLocks(): Promise<OrderLock[]> {
  const orders = new InMemoryOrders();
  orders.add(A, aPendingOrder('1001', { orderId: '91001' }));
  const ports = new InMemoryEditPorts();
  const service = new OrderEditService({
    orders,
    projection: ports,
    editor: ports,
    repricer: ports,
    discounts: ports,
    timeline: ports,
    publisher: ports,
    administrator: { idOf: () => Promise.resolve(42) },
    signals: recordingSignals().signals,
  });
  await service.edit(caller, '1001', anEditInput(2, 5_100));
  return ports.writes.flatMap((write) => EDIT_LOCKS[write] ?? []);
}

/** The merge (D4801): both rows, every count, then the cancel's stock and the kept order's edit (counters, stock). */
async function mergeLocks(): Promise<OrderLock[]> {
  const locks: OrderLock[] = [];
  const orders = new InMemoryOrders();
  const [older, newer] = [aPendingOrder('9', { orderId: '99' }), aPendingOrder('10', { orderId: '910' })];
  const editable = new Map([older, newer].map((order) => [order.id, anEditableOrder({ ...order, id: order.id })]));
  for (const order of [older, newer]) orders.add(A, order);
  orders.twins.set('10', ['9']).set('9', ['10']);
  const preview = { after: { total: 2_500 } } as OrderEditPreview;
  const service = new OrderMergeService({
    orders,
    moves: { move: (...args) => (locks.push('stock'), orders.move(...args)) },
    projection: { find: (_scope, id) => Promise.resolve(editable.get(id) ?? null) },
    editor: { lock: () => (locks.push('orderRows'), Promise.resolve(new InMemoryEditPorts().locked)) },
    repricer: { lockUses: () => (locks.push('counters'), Promise.resolve()) },
    edits: {
      preview: () => Promise.resolve(preview),
      edit: () => (locks.push('counters', 'stock'), Promise.resolve(preview)),
    },
    timeline: { append: () => Promise.resolve() },
    administrator: { idOf: () => Promise.resolve(7) },
    activity: { recordOrder: (scope, activity) => orders.recordOrder(scope, activity) },
  });
  await service.merge(caller, '10');
  return locks;
}

/** A process move through the COD hooks (cancel, restore, a superadmin's transition), each lock-taking call recorded. */
async function moveLocks(from: OrderState, to: OrderState, activeUserId?: number): Promise<OrderLock[]> {
  const locks: OrderLock[] = [];
  const take = (lock: OrderLock) => () => (locks.push(lock), Promise.resolve(true));
  const query = { select: () => query, setLock: () => query, where: () => query, getOne: take('orderRows') };
  const connection = { getRepository: () => ({ createQueryBuilder: () => query }) };
  const transitions = new OrderOpsTransitions(
    {
      createReleasesForOrderLines: take('stock'),
      createAllocationsForOrderLines: take('stock'),
    } as never,
    { isSaleable: take('stock') } as never,
    { getOrderFulfillments: () => Promise.resolve([]) } as never,
    { record: () => Promise.resolve(), isMergedAway: () => Promise.resolve(false) } as never,
    { move: take('counters') } as never,
    connection as never,
    recordingSignals().signals,
  );
  const data = {
    ctx: { activeUserId } as RequestContext,
    order: { id: 42, lines: [{ id: 1, quantity: 1 }] } as never,
  };
  if ((await transitions.refusalOf(from, to, data)) === undefined) await transitions.afterMove(from, to, data);
  return locks;
}

/** Placement's counters-then-stock is pinned by order-intake's `intake-transaction-order.test.ts`. */
describe('the one lock order of every order flow (D4905, D4967)', () => {
  it.each([
    ['edit', editLocks, ['orderRows', 'counters', 'stock']],
    ['merge', mergeLocks, ['orderRows', 'counters', 'stock']],
    ['cancel', () => moveLocks('Pending', 'Cancelled'), ['orderRows', 'counters', 'stock']],
    ['restore', () => moveLocks('Cancelled', 'Pending'), ['orderRows', 'counters', 'stock']],
    ['superadmin cancel', () => moveLocks('Confirmed', 'Cancelled', 1), ['orderRows', 'counters', 'stock']],
  ] as const)('%s takes its locks in the shared order', async (_flow, locksOf, expected) => {
    // Act
    const taken = firstTaken(await locksOf());

    // Assert
    expect(taken).toEqual(expected);
    expect(taken).toEqual(ORDER_LOCK_ORDER.filter((lock) => taken.includes(lock)));
  });
});

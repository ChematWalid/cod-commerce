import { Allocation, ProductVariant } from '@vendure/core';
import { SaleableStockCheck, StockRowLocks, VariantStockRules } from '@cod/plugin-order-intake';
import { ORDER_LOCK_ORDER, type OrderEditPreview, type OrderLock, toBusinessId } from '@cod/shared';
import type { OrderState, RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { OrderEditService } from '../../application/edit/order-edit.service';
import type { HeldOffer } from '../../application/edit/ports';
import { OrderMergeService } from '../../application/merge/order-merge.service';
import { RegisteredFulfilmentPlaces } from '../../infrastructure/fulfilment-places.registry';
import { FulfilmentOpening } from '../../infrastructure/vendure/fulfilment-opening';
import { VendureOrderDispatch } from '../../infrastructure/vendure/order-dispatch.adapter';
import { OrderStockHold } from '../../infrastructure/vendure/order-stock-hold';
import { OrderOpsTransitions } from '../../infrastructure/vendure/order-ops-transitions';
import { anEditableOrder, anEditCaller, anEditInput, InMemoryEditPorts } from '../fakes/edit-fakes';
import { aPendingOrder, InMemoryOrders } from '../fakes/in-memory-orders';
import { everyLineHolds } from '../fakes/held-units';
import { recordingSignals } from '../fakes/recording-order-signals';

const A = { businessId: toBusinessId('1') };
const caller = anEditCaller();

const held = everyLineHolds(100);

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
    linked: ports,
    editor: ports,
    repricer: ports,
    discounts: ports,
    timeline: ports,
    publisher: ports,
    ids: ports,
    administrator: { idOf: () => Promise.resolve(42) },
    signals: recordingSignals().signals,
  });
  await service.edit(caller, '1001', anEditInput(2, 5_100));
  return ports.writes.flatMap((write) => EDIT_LOCKS[write] ?? []);
}

/** The merge (D4801): both rows, every count, the stock of both, then the cancel's stock and the kept order's edit (counters, stock). */
async function mergeRun(): Promise<{ locks: OrderLock[]; lockedUses: HeldOffer[]; keptUses: readonly HeldOffer[] }> {
  const locks: OrderLock[] = [];
  const lockedUses: HeldOffer[] = [];
  const orders = new InMemoryOrders();
  const older = aPendingOrder('9', { orderId: '99', createdAt: new Date('2026-12-01T10:00:00Z') });
  const newer = aPendingOrder('10', { orderId: '910', createdAt: new Date('2026-12-01T12:00:00Z') });
  const keptUses = [{ offerId: '601', amount: 300, code: 'EID' }];
  const editable = new Map([
    [older.id, anEditableOrder({ id: older.id, orderId: older.orderId, appliedOffers: keptUses })],
    [
      newer.id,
      anEditableOrder({ id: newer.id, orderId: newer.orderId, appliedOffers: [{ offerId: '602', amount: 100 }] }),
    ],
  ]);
  for (const order of [older, newer]) orders.add(A, order);
  orders.twins.set('10', ['9']).set('9', ['10']);
  const preview = { after: { total: 2_500 } } as OrderEditPreview;
  const service = new OrderMergeService({
    orders,
    moves: { move: (...args) => (locks.push('stock'), orders.move(...args)) },
    projection: { find: (_scope, id) => Promise.resolve(editable.get(id) ?? null) },
    editor: {
      lock: () => (locks.push('orderRows'), Promise.resolve(new InMemoryEditPorts().locked)),
      lockStock: () => (locks.push('stock'), Promise.resolve()),
    },
    repricer: {
      lockUses: (_scope, _store, held) => (locks.push('counters'), lockedUses.push(...held), Promise.resolve()),
    },
    edits: {
      preview: () => Promise.resolve(preview),
      edit: () => (locks.push('counters', 'stock'), Promise.resolve(preview)),
    },
    timeline: { append: () => Promise.resolve() },
    administrator: { idOf: () => Promise.resolve(7) },
    activity: { recordOrder: (scope, activity) => orders.recordOrder(scope, activity) },
  });
  await service.merge(caller, '10');
  return { locks, lockedUses, keptUses };
}

/** A move's run: the locks in call order and the variant ids of each stock lock. */
interface MoveRun {
  readonly locks: OrderLock[];
  readonly stockIds: string[][];
}

/**
 * A process move through the COD hooks (cancel, restore, a superadmin's transition) with intake's real stock check, so
 * the stock rows' own order shows; lines hold variants 20 then 3, out of id order.
 */
async function moveRun(from: OrderState, to: OrderState, activeUserId?: number): Promise<MoveRun> {
  const run: MoveRun = { locks: [], stockIds: [] };
  const take = (lock: OrderLock) => () => (run.locks.push(lock), Promise.resolve(true));
  const query = {
    select: () => query,
    setLock: () => query,
    where: () => query,
    getOne: take('orderRows'),
  };
  const connection = {
    getRepository: (_ctx: unknown, entity: unknown) => ({
      createQueryBuilder: () => query,
      query: entity === Allocation ? held : take('stock'),
      findOne: ({ where }: { where: { id: string } }) =>
        Promise.resolve(entity === ProductVariant ? { id: Number(where.id), trackInventory: 'TRUE' } : null),
    }),
  };
  const stockLevels = {
    lockStockLevelsForVariants: (_ctx: unknown, ids: readonly unknown[]) => {
      run.stockIds.push(ids.map(String));
      return take('stock')();
    },
  };
  const variants = { getSaleableStockLevel: () => Promise.resolve(100) };
  const rules = new VariantStockRules({} as never);
  const transitions = new OrderOpsTransitions(
    { createReleasesForOrderLines: take('stock'), createAllocationsForOrderLines: take('stock') } as never,
    new SaleableStockCheck(
      new StockRowLocks(connection as never, stockLevels as never, rules),
      variants as never,
      rules,
    ),
    { getOrderFulfillments: () => Promise.resolve([]) } as never,
    {
      record: () => Promise.resolve(),
      isMergedAway: () => Promise.resolve(false),
      madeForOf: () => Promise.resolve(null),
      hasUnsettledParcel: () => Promise.resolve(false),
    } as never,
    { move: take('counters') } as never,
    connection as never,
    recordingSignals().signals,
  );
  const lineOf = (id: number, variantId: number) => ({
    id,
    quantity: 1,
    productVariantId: variantId,
    productVariant: { id: variantId },
  });
  const data = {
    ctx: { activeUserId } as RequestContext,
    order: { id: 42, lines: [lineOf(1, 20), lineOf(2, 3)] } as never,
  };
  if ((await transitions.refusalOf(from, to, data)) === undefined) await transitions.afterMove(from, to, data);
  return run;
}

async function dispatchRun(
  step: 'open' | 'openAsSent' | 'release',
  fulfilments: readonly { id: number; state: string }[],
): Promise<OrderLock[]> {
  const locks: OrderLock[] = [];
  const take = (lock: OrderLock, answer?: unknown) => () => (locks.push(lock), Promise.resolve(answer));
  const query = { select: () => query, setLock: () => query, where: () => query, getOne: take('orderRows') };
  const connection = {
    getRepository: () => ({ createQueryBuilder: () => query, query: held }),
  };
  const stock = new OrderStockHold(
    { lockStockOf: take('stock'), shortagesOf: take('stock', []) } as never,
    { createAllocationsForOrderLines: take('stock') } as never,
    connection as never,
    {} as never,
  );
  const orders = {
    findOne: () => Promise.resolve({ id: 42, state: 'Confirmed', lines: [] }),
    getOrderFulfillments: () => Promise.resolve(fulfilments),
    createFulfillment: take('stock', { id: 5 }),
    transitionFulfillmentToState: take('stock', { id: 5 }),
  };
  const fulfilmentLines = { getFulfillmentLines: () => Promise.resolve([]) };
  const dispatch = new VendureOrderDispatch(
    { findById: () => Promise.resolve({ orderId: '42' }) } as never,
    { onStore: () => Promise.resolve({}) } as never,
    orders as never,
    fulfilmentLines as never,
    stock,
    connection as never,
    {} as never,
    new FulfilmentOpening(orders as never, fulfilmentLines as never, stock, new RegisteredFulfilmentPlaces()),
  );
  const order = { codOrderId: '1001', storeId: '1', fulfilmentId: '5' };
  await dispatch[step](A, order);
  return locks;
}

const IN_ORDER = ['orderRows', 'counters', 'stock'];

/** Placement's counters-then-stock is pinned by order-intake's `intake-transaction-order.test.ts`. */
describe('the one lock order of every order flow (D4905, D4967)', () => {
  it.each([
    ['edit', editLocks],
    ['merge', async () => (await mergeRun()).locks],
    ['cancel', async () => (await moveRun('Pending', 'Cancelled')).locks],
    ['restore', async () => (await moveRun('Cancelled', 'Pending')).locks],
    ['superadmin cancel', async () => (await moveRun('Confirmed', 'Cancelled', 1)).locks],
    ['superadmin restore', async () => (await moveRun('Cancelled', 'Pending', 1)).locks],
  ] as const)('%s takes its locks in the shared order', async (_flow, locksOf) => {
    // Act
    const taken = firstTaken(await locksOf());

    // Assert
    expect(taken).toEqual(IN_ORDER);
    expect(taken).toEqual(ORDER_LOCK_ORDER.filter((lock) => taken.includes(lock)));
  });

  it.each([
    ['opened', 'open', [], ['lock', 'read the shelf', 'sell']],
    ['opened again', 'open', [{ id: 5, state: 'Pending' }], ['lock']],
    ['opened as sent', 'openAsSent', [{ id: 5, state: 'Cancelled' }], ['lock', 'read the shelf', 'sell']],
    ['released', 'release', [{ id: 5, state: 'Pending' }], ['lock', 'give back']],
  ] as const)(
    'a fulfilment %s locks the order row, then the stock once, then writes',
    async (_case, step, fulfilments, onStock) => {
      const locks = await dispatchRun(step, fulfilments);

      expect(locks).toEqual(['orderRows', ...onStock.map(() => 'stock')]);
    },
  );

  it("locks the kept order's uses with the merge's counters, so its edit re-takes only held counters", async () => {
    // Act
    const { lockedUses, keptUses } = await mergeRun();

    // Assert: the re-priced offers are covered by the store-wide offer lock (D4905), the codes by this.
    expect(lockedUses).toEqual(expect.arrayContaining([...keptUses]));
  });

  it.each([
    ['cancel', 'Pending', 'Cancelled'],
    ['restore', 'Cancelled', 'Pending'],
  ] as const)(
    'a %s locks stock rows in ascending variant id whatever the order of the lines',
    async (_flow, from, to) => {
      // Act
      const { stockIds } = await moveRun(from, to);

      // Assert
      expect(stockIds).toEqual([['3'], ['20']]);
    },
  );
});

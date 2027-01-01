import { RequestTenantScope, TenantRepositoryFactory, TenantTransaction } from '@cod/plugin-tenancy';
import { type TenantScope, toBusinessId } from '@cod/shared';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { RequestContextService } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrderEntity } from '../../infrastructure/cod-order.entity';
import { CodOrderCashReader } from '../../infrastructure/cod-order-cash.reader';
import { CodOrderLocks } from '../../infrastructure/cod-order-locks';
import { CodOrderPayoutWriter } from '../../infrastructure/cod-order-payout.writer';
import { lockedHeldOrders } from '../../infrastructure/held-orders.sql';
import { projectionKit } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 300_000;
const DELIVERED = `status = 'Delivered', "deliveredAt" = '2026-12-10T10:00:00Z', "endId" = 1`;
const MANY = 5_000;

describe('the cash carriers hold, read from the orders (D6300)', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(1018, 'test-held-cash');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;
  let lastCarrier = 5_000;

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 1_018_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  const reader = () => server.app.get(CodOrderCashReader);
  const writer = () => server.app.get(CodOrderPayoutWriter);
  const newCarrier = () => String((lastCarrier += 1));
  const scope = () => kit.scopeOf(fixtures.a);
  const seeded = async (carrier: string, total: number, ending: string, business = fixtures.a): Promise<string> => {
    const { id } = await kit.seedOrder(business, business.stores[0], { total });
    await kit.sql(`UPDATE cod_order SET "carrierAccountId" = $2, ${ending} WHERE id = $1`, [id, carrier]);
    return id;
  };
  const inTransaction = async <T>(work: (tx: TenantScope) => Promise<T>): Promise<T> => {
    const businessId = toBusinessId(fixtures.a.businessId);
    const ctx = await server.app.get(RequestContextService).create({ apiType: 'admin' });
    return server.app
      .get(TenantTransaction)
      .run(ctx, { businessId }, (tx) => work(new RequestTenantScope(tx, businessId)));
  };

  it('is every order whose parcel ended with cash that no payout covers, whatever its status', async () => {
    const carrier = newCarrier();
    const held = [
      await seeded(carrier, 3_500, DELIVERED),
      await seeded(carrier, 2_500, `${DELIVERED}, "exchangeCredit" = 1000`),
      await seeded(carrier, 2_000, `status = 'Cancelled', "deliveredAt" = '2026-12-05T10:00:00Z'`),
    ];
    await seeded(carrier, 2_500, `${DELIVERED}, "exchangeCredit" = 2500`);
    await seeded(
      carrier,
      2_500,
      `${DELIVERED}, "exchangeCredit" = 1000, "acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = 900`,
    );
    await seeded(carrier, 900, `status = 'Shipped'`);
    await seeded(carrier, 900, `status = 'Delivered'`);
    await seeded(carrier, 900, `status = 'Returned', "lostAt" = now()`);
    await seeded(carrier, 900, `${DELIVERED}, "payoutState" = 'paid'`);
    await seeded(carrier, 900, DELIVERED, fixtures.b);

    const ofCarrier = (await reader().heldByCarrier(await scope(), [held[2] ?? ''])).find(
      ({ carrierAccountId }) => carrierAccountId === carrier,
    );
    const { fingerprint } = await reader().heldBy(await scope(), carrier, { disputedIds: held.slice(2) });

    expect(ofCarrier).toEqual({
      ...{ carrierAccountId: carrier, amount: 7_000, orderCount: 3, fingerprint },
      ...{ disputed: { amount: 2_000, orderCount: 1 }, oldestAt: new Date('2026-12-05T10:00:00Z') },
    });
    const locked = await inTransaction((tx) => writer().lockAllHeldByIdAscending(tx, carrier));
    expect(locked.map(({ id }) => id)).toEqual(held);
  });

  it('has a fingerprint of the cash, the time and the dispute of each order, and not of the id of its end', async () => {
    const carrier = newCarrier();
    const [first, second] = [await seeded(carrier, 1_000, DELIVERED), await seeded(carrier, 2_000, DELIVERED)];
    const none = { disputedIds: [] };
    const now = async (window: Parameters<CodOrderCashReader['heldBy']>[2] = none) =>
      (await reader().heldBy(await scope(), carrier, window)).fingerprint;
    const change = (columns: string) => kit.sql(`UPDATE cod_order SET ${columns} WHERE id = $1`, [first]);
    const before = await now();

    expect(await now({ disputedIds: [], amongIds: [first, second] })).toBe(before);
    await change('"endId" = 2');
    expect(await now()).toBe(before);
    const others = [await now({ disputedIds: [first] }), await now({ disputedIds: [], amongIds: [second] })];
    for (const columns of [`total = 1500`, `total = 1000, "deliveredAt" = '2026-12-10T10:00:00.001Z'`]) {
      await change(columns);
      others.push(await now());
    }

    expect(new Set([before, ...others]).size).toBe(5);
  });

  it('counts a part accepted and what a returned parcel brought', async () => {
    const carrier = newCarrier();
    await seeded(carrier, 5_000, `${DELIVERED}, "acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = 2500`);
    await seeded(
      carrier,
      4_000,
      `status = 'Returned', "returnedAt" = now(), "acceptanceId" = 1, "acceptanceVersion" = 1, "returnedCash" = 500`,
    );

    expect(await reader().heldBy(await scope(), carrier, { disputedIds: [] })).toMatchObject({
      amount: 3_000,
      orderCount: 2,
    });
  });

  it('stays the same when delivered goods come back later', async () => {
    const carrier = newCarrier();
    await seeded(carrier, 3_500, `${DELIVERED}, "returnedAt" = now()`);

    expect(await reader().heldBy(await scope(), carrier, { disputedIds: [] })).toMatchObject({
      amount: 3_500,
      orderCount: 1,
    });
  });

  it('is summed before a day, while the fingerprint stays that of everything held', async () => {
    const carrier = newCarrier();
    await seeded(carrier, 1_000, `"deliveredAt" = '2026-11-20T10:00:00Z'`);
    await seeded(
      carrier,
      4_000,
      `status = 'Returned', "returnedAt" = '2026-11-21T10:00:00Z', "acceptanceId" = 1, "acceptanceVersion" = 1, "returnedCash" = 500`,
    );
    await seeded(carrier, 2_000, `"deliveredAt" = '2026-12-02T10:00:00Z'`);
    const all = await reader().heldBy(await scope(), carrier, { disputedIds: [] });

    const before = await reader().heldBy(await scope(), carrier, {
      ...{ disputedIds: [], endedBefore: new Date('2026-12-01T00:00:00Z') },
    });

    expect(before).toEqual({ amount: 1_500, orderCount: 2, fingerprint: all.fingerprint });
    expect(all).toMatchObject({ amount: 3_500, orderCount: 3 });
  });

  it('is listed page by page in the order of ids', async () => {
    const carrier = newCarrier();
    const ids = [await seeded(carrier, 1_000, DELIVERED), await seeded(carrier, 2_000, DELIVERED)];

    const first = await reader().heldOrders(await scope(), carrier, { disputedIds: [], limit: 1 });
    const second = await reader().heldOrders(await scope(), carrier, {
      disputedIds: [],
      limit: 1,
      afterId: first.nextAfterId ?? '',
    });

    expect(first).toMatchObject({ orders: [{ id: ids[0], amount: 1_000, endId: '1' }], nextAfterId: ids[0] });
    expect(second).toMatchObject({ orders: [{ id: ids[1], storeId: fixtures.a.stores[0].id }], nextAfterId: null });
  });

  it('marks as disputed only orders due whole, of its own business', async () => {
    const carrier = newCarrier();
    const whole = await seeded(carrier, 1_000, DELIVERED);
    const partly = await seeded(
      carrier,
      1_000,
      `${DELIVERED}, "acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = 500`,
    );
    const plain = await seeded(carrier, 1_000, DELIVERED);
    const theirs = await seeded(carrier, 1_000, DELIVERED, fixtures.b);

    const { orders } = await reader().heldOrders(await scope(), carrier, {
      ...{ disputedIds: [whole, partly, theirs], limit: 10 },
    });

    expect(orders.map(({ id, isDisputed }) => [id, isDisputed])).toEqual([
      [whole, true],
      [partly, false],
      [plain, false],
    ]);
  });

  it('names the held orders whose end has no id yet', async () => {
    const carrier = newCarrier();
    await seeded(carrier, 1_000, DELIVERED);
    const old = await seeded(carrier, 1_000, DELIVERED.replace(`"endId" = 1`, `"endId" = NULL`));

    expect(await reader().heldWithoutEnd(await scope(), carrier)).toMatchObject([
      { id: old, endedAt: new Date('2026-12-10T10:00:00Z') },
    ]);
  });

  it('is on the road while a dispatched order has not ended, at what its courier collects', async () => {
    const carrier = newCarrier();
    const before = await reader().onTheRoad(await scope());
    const SENT = `status = 'Shipped', "dispatchedAt" = now()`;
    await seeded(carrier, 3_000, SENT);
    await seeded(carrier, 2_500, `${SENT}, "exchangeCredit" = 1000`);
    await seeded(carrier, 9_000, `status = 'Confirmed'`);
    for (const end of ['deliveredAt', 'returnedAt', 'lostAt'])
      await seeded(carrier, 9_000, `${SENT}, "${end}" = now()`);
    for (const status of ['Returned', 'Cancelled'])
      await seeded(carrier, 9_000, `status = '${status}', "dispatchedAt" = now()`);
    await seeded(carrier, 9_000, SENT, fixtures.b);

    const after = await reader().onTheRoad(await scope());

    expect([after.amount - before.amount, after.orderCount - before.orderCount]).toEqual([4_500, 2]);
  });

  it('ends for the marked orders and comes back when the mark is taken off', async () => {
    const carrier = newCarrier();
    const ids = [await seeded(carrier, 1_000, DELIVERED), await seeded(carrier, 2_000, DELIVERED)];
    const heldNow = async () => (await reader().heldBy(await scope(), carrier, { disputedIds: [] })).amount;

    await inTransaction((tx) => writer().mark(tx, ids, 'withdrawn'));
    const covered = await heldNow();
    await inTransaction((tx) => writer().mark(tx, ids, null));

    expect([covered, await heldNow()]).toEqual([0, 3_000]);
  });

  it('is neither marked nor locked outside a transaction, nor marked for another business', async () => {
    const carrier = newCarrier();
    const theirs = await seeded(carrier, 1_000, DELIVERED, fixtures.b);
    const outside = await scope();

    await expect(writer().mark(outside, [theirs], 'paid')).rejects.toThrow('inside the transaction');
    await expect(writer().lockAllHeldByIdAscending(outside, carrier)).rejects.toThrow('inside the transaction');
    await expect(server.app.get(CodOrderLocks).byIdAscending(outside, [theirs])).rejects.toThrow('inside the');
    await expect(inTransaction((tx) => writer().mark(tx, [theirs], 'paid'))).rejects.toThrow('0 of 1');
    expect(await kit.rowOf(theirs)).toMatchObject({ payoutState: null });
  });

  it('knows no payout state but paid and withdrawn', async () => {
    const id = await seeded(newCarrier(), 1_000, DELIVERED);

    await expect(kit.sql(`UPDATE cod_order SET "payoutState" = 'awaiting' WHERE id = $1`, [id])).rejects.toThrow(
      'CHK_cod_order_payout_state',
    );
  });

  it('is read by its own index when a carrier holds thousands of orders', async () => {
    const carrier = newCarrier();
    const id = await seeded(carrier, 1_000, DELIVERED);
    const columns = (
      await kit.sql<{ name: string }>(
        `SELECT column_name AS name FROM information_schema.columns
           WHERE table_name = 'cod_order' AND column_name NOT IN ('id', 'orderId', 'orderNumber', 'quoteHash', 'payoutState')`,
      )
    ).map(({ name }) => `"${name}"`);
    await kit.sql(
      `INSERT INTO cod_order (id, "orderId", "payoutState", ${columns.join(', ')})
         SELECT 200000000 + n, 200000000 + n, CASE WHEN n > ${String(MANY)} THEN 'paid' END, ${columns.join(', ')}
           FROM cod_order, generate_series(1, ${String(MANY * 4)}) n WHERE id = $1`,
      [id],
    );
    await kit.sql('ANALYZE cod_order');

    const locked = await inTransaction((tx) => writer().lockAllHeldByIdAscending(tx, carrier));
    const plan = await inTransaction((tx) => {
      const orders = server.app.get(TenantRepositoryFactory).for(CodOrderEntity);
      const [statement, parameters] = lockedHeldOrders(tx, orders, carrier).getQueryAndParameters();
      return kit.sql<{ 'QUERY PLAN': string }>(`EXPLAIN ${statement}`, parameters);
    });

    expect(locked).toHaveLength(MANY + 1);
    expect(plan.map((line) => line['QUERY PLAN']).join('\n')).toContain('cod_order_held_cash');
  });
});

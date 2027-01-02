import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { COD_ORDER_STATES, exchangeOutcomeOf, exchangeSettlementOf } from '@cod/shared';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { BuyerOrders } from '../../infrastructure/buyer-orders.reader';
import { projectionKit } from './cod-order-projection-kit';
import { sqlOf } from './order-mechanics-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 968;
const PHONE = '+213661000010';
const SHARED_PHONE = '+213661000020';
const EXCHANGE_PHONE = '+213662000001';
const PAGED_PHONE = '+213661000030';

/** The buyer reader customers projects and shows a customer through (D4701), on a real Postgres. */
describe('buyer orders reader', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-buyer-orders');
  let fixtures: TwoBusinesses;
  let endedPhones = 0;
  let kit: ReturnType<typeof projectionKit>;
  const reader = (): BuyerOrders => server.app.get(BuyerOrders);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 40_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('counts a buyer per status group, spent from the cash collected, across the stores', async () => {
    // Arrange
    const { a } = fixtures;
    const [first, second] = [a.stores[0], a.stores[1]];
    await kit.seedOrder(a, first, { phone: PHONE, status: 'Pending', total: 1000, at: '2026-02-01T00:00:00Z' });
    await kit.seedOrder(a, first, { phone: PHONE, status: 'PartiallyDelivered', total: 2000 });
    await kit.seedOrder(a, second, { phone: PHONE, status: 'Delivered', total: 3000 });
    await kit.seedOrder(a, second, { phone: PHONE, status: 'Delivered', total: 4000 });
    await kit.seedOrder(a, first, { phone: PHONE, status: 'Returned', total: 5000, at: '2026-03-01T00:00:00Z' });
    await kit.seedOrder(a, first, {
      phone: PHONE,
      status: 'Cancelled',
      total: 6000,
      name: 'Latest Name',
      communeOns: 1602,
      at: '2026-04-01T00:00:00Z',
    });

    // Act
    const stats = await reader().statsOf(await kit.scopeOf(a), PHONE);

    // Assert
    expect(stats).toEqual({
      ordersCount: 6,
      inProgressCount: 2,
      deliveredCount: 2,
      returnedCount: 1,
      canceledCount: 1,
      spent: 7000,
      firstOrderAt: new Date('2026-01-01T00:00:00Z'),
      lastOrderAt: new Date('2026-04-01T00:00:00Z'),
      lastReturnedAt: new Date('2026-03-01T00:00:00Z'),
      storeIds: [first.id, second.id].sort(),
      name: 'Latest Name',
      wilayaCode: '16',
      communeOns: 1602,
    });
  });

  it('counts an exchange for the cash its courier collected, as the shared settlement works it out', async () => {
    // Arrange: every state, with and without each time, each with a credit below, at and above the total.
    const { a } = fixtures;
    const at = new Date('2026-12-20T10:00:00Z');
    const scope = await kit.scopeOf(a);
    const times = [null, at];
    const lost = COD_ORDER_STATES.map((status) => ({
      ...{ status, deliveredAt: null, returnedAt: null, lostAt: at },
      credit: 1_000,
    }));
    const others = COD_ORDER_STATES.flatMap((status) =>
      times.flatMap((deliveredAt) =>
        times.flatMap((returnedAt) =>
          [0, 1_000, 3_000, 5_000].map((credit) => ({ status, deliveredAt, returnedAt, lostAt: null, credit })),
        ),
      ),
    );

    let before = 0;
    for (const { credit, ...facts } of [...others, ...lost]) {
      const { id } = await kit.seedOrder(a, a.stores[0], { phone: EXCHANGE_PHONE, status: facts.status, total: 3_000 });
      await sqlOf(server.app)(
        'UPDATE cod_order SET "exchangeCredit" = $2, "deliveredAt" = $3, "returnedAt" = $4, "lostAt" = $5 WHERE id = $1',
        [id, credit, facts.deliveredAt, facts.returnedAt, facts.lostAt],
      );

      // Act
      const spent = (await reader().statsOf(scope, EXCHANGE_PHONE))?.spent ?? 0;

      // Assert
      const outcome = exchangeOutcomeOf({ ...facts, dispatchedAt: null });
      const { state, collect } = exchangeSettlementOf({ total: 3_000, credit, outcome });
      expect([facts, credit, spent - before]).toEqual([facts, credit, state === 'due' ? collect : 0]);
      before = spent;
    }
  });

  it.each([
    ['counts the cash of a cancelled order its carrier delivered anyway', 'Cancelled', '"deliveredAt" = now()', 3_500],
    ['counts nothing of a cancelled order never delivered', 'Cancelled', '"deliveredAt" = NULL', 0],
    ['counts an order an administrator marked Delivered', 'Delivered', '"deliveredAt" = NULL', 3_500],
    ['counts nothing of one marked Delivered whose parcel came back', 'Delivered', '"returnedAt" = now()', 0],
    ['counts nothing of one marked Delivered whose parcel was lost', 'Delivered', '"lostAt" = now()', 0],
    [
      'counts what the courier took on a partly accepted order',
      'Delivered',
      '"deliveredAt" = now(), "acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = 2500',
      2_500,
    ],
    [
      'counts 0 on an order accepted for nothing, not its total',
      'Delivered',
      '"deliveredAt" = now(), "acceptanceId" = 1, "acceptanceVersion" = 1, "acceptedTotal" = 0',
      0,
    ],
    [
      'counts what the buyer of a returned order paid for the delivery',
      'Returned',
      '"returnedAt" = now(), "acceptanceId" = 1, "acceptanceVersion" = 1, "returnedCash" = 500',
      500,
    ],
  ])('%s', async (_name, status, ending, spent) => {
    // Arrange
    const { a } = fixtures;
    const phone = `+2136627${String((endedPhones += 1)).padStart(5, '0')}`;
    const { id } = await kit.seedOrder(a, a.stores[0], { phone, status, total: 3_500 });
    await kit.sql(`UPDATE cod_order SET ${ending} WHERE id = $1`, [id]);

    // Act
    const stats = await reader().statsOf(await kit.scopeOf(a), phone);

    // Assert
    expect(stats).toMatchObject({ ordersCount: 1, spent });
  });

  it("counts an order whose parcel was lost among the buyer's orders, not among those that came back", async () => {
    const { a } = fixtures;
    const phone = '+213661777001';
    const lost = await kit.seedOrder(a, a.stores[0], { phone, status: 'Returned', total: 1_000 });
    await sqlOf(server.app)('UPDATE cod_order SET "lostAt" = now() WHERE id = $1', [lost.id]);

    const stats = await reader().statsOf(await kit.scopeOf(a), phone);

    expect(stats).toMatchObject({
      ordersCount: 1,
      inProgressCount: 0,
      returnedCount: 0,
      lastReturnedAt: null,
      spent: 0,
    });
  });

  it('keeps two businesses with the same phone apart', async () => {
    // Arrange
    const { a, b } = fixtures;
    await kit.seedOrder(a, a.stores[0], { phone: SHARED_PHONE, status: 'Delivered', total: 1500 });
    await kit.seedOrder(b, b.stores[0], { phone: SHARED_PHONE, status: 'Delivered', total: 2500 });
    await kit.seedOrder(b, b.stores[0], { phone: SHARED_PHONE });

    // Act
    const inA = await reader().statsOf(await kit.scopeOf(a), SHARED_PHONE);
    const inB = await reader().statsOf(await kit.scopeOf(b), SHARED_PHONE);

    // Assert
    expect(inA).toMatchObject({ ordersCount: 1, spent: 1500, storeIds: [a.stores[0].id] });
    expect(inB).toMatchObject({ ordersCount: 2, spent: 2500, storeIds: [b.stores[0].id] });
  });

  it('answers no stats for a phone without orders', async () => {
    // Act
    const stats = await reader().statsOf(await kit.scopeOf(fixtures.a), '+213661999999');

    // Assert
    expect(stats).toBeNull();
  });

  it("pages a buyer's orders newest first, within the stores and states asked", async () => {
    // Arrange
    const { a } = fixtures;
    const [reached, hidden] = [a.stores[0], a.stores[1]];
    const old = await kit.seedOrder(a, reached, { phone: PAGED_PHONE, at: '2026-01-02T00:00:00Z' });
    const shipped = await kit.seedOrder(a, reached, { phone: PAGED_PHONE, status: 'Shipped', at: '2026-01-03Z' });
    const recent = await kit.seedOrder(a, reached, { phone: PAGED_PHONE, at: '2026-01-04T00:00:00Z' });
    await kit.seedOrder(a, hidden, { phone: PAGED_PHONE, at: '2026-01-05T00:00:00Z' });
    const scope = await kit.scopeOf(a);

    // Act
    const page = await reader().ordersOf(scope, [reached.id], PAGED_PHONE, { offset: 0, limit: 2 });
    const pending = await reader().ordersOf(scope, [reached.id], PAGED_PHONE, {
      offset: 0,
      limit: 10,
      states: ['Pending'],
    });

    // Assert
    expect(page.total).toBe(3);
    expect(page.items.map((order) => order.id)).toEqual([recent.id, shipped.id]);
    expect(page.items[0]).toMatchObject({ storeId: reached.id, status: 'Pending', itemCount: 2, total: 9100 });
    expect(pending.items.map((order) => order.id)).toEqual([recent.id, old.id]);
  });

  it('counts the addresses a buyer used in the stores asked', async () => {
    // Arrange
    const { a } = fixtures;
    const phone = '+213661000040';
    await kit.seedOrder(a, a.stores[0], { phone, communeOns: 1601, deliveryType: 'home' });
    await kit.seedOrder(a, a.stores[0], { phone, communeOns: 1601, deliveryType: 'home' });
    await kit.seedOrder(a, a.stores[0], { phone, communeOns: 1601, deliveryType: 'stopdesk' });
    await kit.seedOrder(a, a.stores[1], { phone, communeOns: 1603, deliveryType: 'home' });

    // Act
    const addresses = await reader().addressesOf(await kit.scopeOf(a), [a.stores[0].id], phone);

    // Assert
    expect(addresses).toEqual([
      { wilayaCode: '16', communeOns: 1601, deliveryType: 'home', count: 2 },
      { wilayaCode: '16', communeOns: 1601, deliveryType: 'stopdesk', count: 1 },
    ]);
  });

  it("answers each phone's latest contact within the stores asked, never another store's or business's", async () => {
    // Arrange
    const { a, b } = fixtures;
    const phone = '+213661000045';
    const onlyS2 = '+213661000046';
    await kit.seedOrder(a, a.stores[0], { phone, name: 'Sara', communeOns: 1602, at: '2026-05-01T00:00:00Z' });
    await kit.seedOrder(a, a.stores[1], { phone, name: 'Nadia', communeOns: 1603, at: '2026-06-01T00:00:00Z' });
    await kit.seedOrder(a, a.stores[1], { phone: onlyS2, name: 'Lina' });
    await kit.seedOrder(b, b.stores[0], { phone, name: 'Other', at: '2026-07-01T00:00:00Z' });
    const scope = await kit.scopeOf(a);

    // Act
    const inS1 = await reader().contactsOf(scope, [a.stores[0].id], [phone, onlyS2]);
    const inBoth = await reader().contactsOf(scope, [a.stores[0].id, a.stores[1].id], [phone]);

    // Assert
    expect(inS1).toEqual([{ phoneE164: phone, name: 'Sara', wilayaCode: '16', communeOns: 1602 }]);
    expect(inBoth).toEqual([{ phoneE164: phone, name: 'Nadia', wilayaCode: '16', communeOns: 1603 }]);
  });

  it("finds an order's phone in its business only", async () => {
    // Arrange
    const { a, b } = fixtures;
    const own = await kit.seedOrder(a, a.stores[0], { phone: '+213661000050' });
    const foreign = await kit.seedOrder(b, b.stores[0], { phone: '+213661000060' });
    const scope = await kit.scopeOf(a);

    // Act
    const found = await reader().phoneOf(scope, own.id);
    const crossed = await reader().phoneOf(scope, foreign.id);

    // Assert
    expect([found, crossed]).toEqual(['+213661000050', null]);
  });

  it("lists the business's phones in order, page by page, never another business's", async () => {
    // Arrange
    const { a, b } = fixtures;
    const scope = await kit.scopeOf(a);
    const phonesOfA = await kit.sql<{ phone: string }>(
      `SELECT DISTINCT "phoneE164" AS phone FROM cod_order WHERE "businessId" = $1 ORDER BY 1`,
      [scope.businessId],
    );

    // Act
    const first = await reader().phonesAfter(scope, null, 2);
    const rest = await reader().phonesAfter(scope, first[first.length - 1] ?? null, 100);
    const inB = await reader().phonesAfter(await kit.scopeOf(b), null, 100);

    // Assert
    expect(first).toHaveLength(2);
    expect([...first, ...rest]).toEqual(phonesOfA.map((row) => row.phone));
    expect(inB).not.toContain(PHONE);
  });
});

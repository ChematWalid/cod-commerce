import { RequestTenantScope, TenantTransaction } from '@cod/plugin-tenancy';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { CodOrderDispatchReader } from '../../infrastructure/cod-order-dispatch.reader';
import { projectionKit, storesOf } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';
import { aVariant } from './order-mechanics-kit';

const BOOT_TIMEOUT_MS = 120_000;
const SNOWFLAKE_WORKER_ID = 949;

/** What carriers read of an order to dispatch it (P5.S1, #509), as a worker: on no store's channel. */
describe('cod order dispatch reader', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(SNOWFLAKE_WORKER_ID, 'test-cod-order-dispatch-reader');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;
  const reader = (): CodOrderDispatchReader => server.app.get(CodOrderDispatchReader);

  /** Points the seeded order's one line at `variantId`. */
  const setVariant = (codOrderId: string, variantId: string, productId: string | null = '3') =>
    kit.sql('UPDATE cod_order_item SET "variantId" = $2, "productId" = $3 WHERE "codOrderId" = $1', [
      codOrderId,
      variantId,
      productId,
    ]);

  const pack = (codOrderId: string, componentId: string, variantId: string, quantity: number) =>
    kit.sql(
      `INSERT INTO cod_order_item_component ("id", "businessId", "storeId", "itemId", "productId", "variantId",
         "quantity", "listPrice", "shareTotal")
       SELECT $2, "businessId", "storeId", id, 4, $3, $4, 100, 100 FROM cod_order_item WHERE "codOrderId" = $1`,
      [codOrderId, componentId, variantId, quantity],
    );

  /** The statements `work` sent that read `table`. */
  const readsOf = async (table: string, work: () => Promise<unknown>): Promise<number> => {
    const { logger } = server.app.get(TransactionalConnection).rawConnection;
    const original = logger.logQuery.bind(logger);
    let reads = 0;
    logger.logQuery = (query, parameters, runner) => {
      if (query.includes(`FROM "${table}"`)) reads += 1;
      original(query, parameters, runner);
    };
    await work().finally(() => {
      logger.logQuery = original;
    });
    return reads;
  };

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 40_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('reads the buyer, the money and the named lines of an order', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await kit.seedOrder(a, a.stores[1], { status: 'Confirmed', deliveryType: 'stopdesk', total: 9_600 });
    const variantId = await aVariant(server.app, a.stores[1], 'Blue scarf', 4_550);
    await setVariant(order.id, variantId);
    await kit.sql(
      `UPDATE cod_order SET "orderNumber" = '#00000007', address = '3 rue Didouche', "buyerNote" = 'Call first',
         "carrierAccountId" = 88, "assigneeId" = 42 WHERE id = $1`,
      [order.id],
    );

    // Act
    const found = await reader().findForDispatch(await kit.scopeOf(a), storesOf(a), [order.id]);

    // Assert
    expect(found).toEqual([
      {
        id: order.id,
        orderId: order.orderId,
        storeId: a.stores[1].id,
        orderNumber: '#00000007',
        status: 'Confirmed',
        createdAt: new Date('2026-01-01T00:00:00.000Z'),
        carrierAccountId: '88',
        assigneeId: '42',
        buyerNote: 'Call first',
        recipient: {
          name: 'Buyer',
          phoneE164: '+213555000001',
          wilayaCode: '16',
          communeOns: 1601,
          address: '3 rue Didouche',
        },
        deliveryType: 'desk',
        collect: 9_600,
        exchange: null,
        items: [{ variantId, productId: '3', label: 'Blue scarf', quantity: 2, components: [] }],
      },
    ]);
  });

  it('names the products packed in a line by ascending variant, under the name of the pack', async () => {
    // Arrange
    const { a, b } = fixtures;
    const [store] = a.stores;
    const order = await kit.seedOrder(a, store);
    const packVariant = await aVariant(server.app, store, 'Summer pack', 4_550);
    const [shirt, cap] = [
      await aVariant(server.app, store, 'Packed shirt', 2_000),
      await aVariant(server.app, store, 'Packed cap', 1_000),
    ];
    const foreign = await aVariant(server.app, b.stores[0], 'Foreign packed secret', 100);
    await setVariant(order.id, packVariant);
    await pack(order.id, '70003', foreign, 2);
    await pack(order.id, '70002', cap, 2);
    await pack(order.id, '70001', shirt, 4);

    // Act
    const [found] = await reader().findForDispatch(await kit.scopeOf(a), storesOf(a), [order.id]);

    // Assert
    expect(found?.items).toEqual([
      {
        variantId: packVariant,
        productId: '3',
        label: 'Summer pack',
        quantity: 2,
        components: [
          { variantId: shirt, productId: '4', label: 'Packed shirt', quantity: 4 },
          { variantId: cap, productId: '4', label: 'Packed cap', quantity: 2 },
          { variantId: foreign, productId: '4', label: null, quantity: 2 },
        ],
      },
    ]);
  });

  it('reads the orders and their lines once each, however many are asked', async () => {
    // Arrange
    const { a } = fixtures;
    const ids: string[] = [];
    for (const store of [a.stores[0], a.stores[1], a.stores[0], a.stores[0]]) {
      ids.push((await kit.seedOrder(a, store)).id);
    }
    const scope = await kit.scopeOf(a);
    const read = () => reader().findForDispatch(scope, storesOf(a), ids);

    // Act
    const found = await read();
    const reads = [
      await readsOf('cod_order', read),
      await readsOf('cod_order_item', read),
      await readsOf('cod_order_item_component', read),
    ];

    // Assert
    expect(found.map((order) => order.id)).toEqual(ids);
    expect(found.every((order) => order.items.length === 1 && order.deliveryType === 'home')).toBe(true);
    expect(reads).toEqual([1, 1, 1]);
  });

  it('asks the courier of an exchange for the difference only, and says whether it is still the latest', async () => {
    // Arrange: two exchanges of one order; the original names the second.
    const { a } = fixtures;
    const store = a.stores[0];
    const original = await kit.seedOrder(a, store, { status: 'Delivered', total: 9_600 });
    const [older, latest, covered] = [
      await kit.seedOrder(a, store, { status: 'Confirmed', total: 5_000 }),
      await kit.seedOrder(a, store, { status: 'Confirmed', total: 5_000 }),
      await kit.seedOrder(a, store, { status: 'Confirmed', total: 5_000 }),
    ];
    const link = 'UPDATE cod_order SET "exchangeOfOrderId" = $2, "exchangeCredit" = $3 WHERE id = $1';
    await kit.sql(link, [older.id, original.id, 3_000]);
    await kit.sql(link, [latest.id, original.id, 3_500]);
    await kit.sql(link, [covered.id, original.id, 7_000]);
    await kit.sql('UPDATE cod_order SET "exchangeSiblingOrderId" = $2 WHERE id = $1', [original.id, latest.id]);
    await kit.sql('UPDATE cod_order SET "discountTotal" = 300 WHERE id = $1', [latest.id]);

    // Act
    const found = await reader().findForDispatch(await kit.scopeOf(a), storesOf(a), [
      older.id,
      latest.id,
      covered.id,
      original.id,
    ]);

    // Assert
    expect(found.map(({ id, collect, exchange }) => ({ id, collect, exchange }))).toEqual([
      { id: original.id, collect: 9_600, exchange: null },
      { id: older.id, collect: 2_000, exchange: { originalId: original.id, isCurrent: false, goodsValue: 9_100 } },
      { id: latest.id, collect: 1_500, exchange: { originalId: original.id, isCurrent: true, goodsValue: 8_800 } },
      { id: covered.id, collect: 0, exchange: { originalId: original.id, isCurrent: false, goodsValue: 9_100 } },
    ]);
  });

  it('locks the orders for the rest of the transaction when asked, and only then', async () => {
    // Arrange
    const { a } = fixtures;
    const order = await kit.seedOrder(a, a.stores[0]);
    const other = server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    const locksIn = async (lock: boolean): Promise<boolean> => {
      const { ctx, businessId } = await kit.scopeOf(a);
      return server.app.get(TenantTransaction).run(ctx, { businessId }, async (tx) => {
        await reader().findForDispatch(new RequestTenantScope(tx, businessId), storesOf(a), [order.id], { lock });
        const sql = 'SELECT id FROM cod_order WHERE id = $1 FOR UPDATE SKIP LOCKED';
        const free = (await other.query(sql, [order.id])) as unknown[];
        return free.length === 0;
      });
    };

    // Act
    const held = [await locksIn(true), await locksIn(false)];
    await other.release();

    // Assert
    expect(held).toEqual([true, false]);
  });

  it('says where orders are and whose, within the business and the stores given', async () => {
    // Arrange
    const { a, b } = fixtures;
    const [own, hidden, foreign] = [
      await kit.seedOrder(a, a.stores[0]),
      await kit.seedOrder(a, a.stores[1]),
      await kit.seedOrder(b, b.stores[0]),
    ];
    await kit.sql('UPDATE cod_order SET "assigneeId" = 42 WHERE id = $1', [own.id]);
    const ids = [own.id, hidden.id, foreign.id];

    // Act
    const places = await reader().placesOf(await kit.scopeOf(a), [a.stores[0].id, b.stores[0].id], ids);

    // Assert
    expect(places).toEqual([{ id: own.id, storeId: a.stores[0].id, assigneeId: '42' }]);
  });

  it("reads nothing of another business's or an unreachable store's order", async () => {
    // Arrange
    const { a, b } = fixtures;
    const foreign = await kit.seedOrder(b, b.stores[0]);
    const hidden = await kit.seedOrder(a, a.stores[1]);
    const scope = await kit.scopeOf(a);

    // Act
    const crossed = await reader().findForDispatch(scope, storesOf(a, b), [foreign.id, '999999']);
    const unreached = await reader().findForDispatch(scope, [a.stores[0].id], [hidden.id]);
    const noStores = await reader().findForDispatch(scope, [], [hidden.id]);

    // Assert
    expect([crossed, unreached, noStores]).toEqual([[], [], []]);
  });

  it("never names another business's variant, and names one of its own that was deleted since", async () => {
    // Arrange
    const { a, b } = fixtures;
    const store = a.stores[0];
    const [crossed, gone] = [await kit.seedOrder(a, store), await kit.seedOrder(a, store)];
    const foreignVariant = await aVariant(server.app, b.stores[0], 'Foreign secret', 100);
    const deletedVariant = await aVariant(server.app, store, 'Old kaftan', 100);
    await setVariant(crossed.id, foreignVariant, null);
    await setVariant(gone.id, deletedVariant, null);
    await kit.sql('UPDATE product_variant SET "deletedAt" = now() WHERE id = $1', [deletedVariant]);
    const [variant] = await kit.sql<{ productId: number }>('SELECT "productId" FROM product_variant WHERE id = $1', [
      deletedVariant,
    ]);

    // Act
    const found = await reader().findForDispatch(await kit.scopeOf(a), storesOf(a), [crossed.id, gone.id]);

    // Assert
    expect(found.flatMap((order) => order.items)).toEqual([
      { variantId: foreignVariant, productId: null, label: null, quantity: 2, components: [] },
      {
        variantId: deletedVariant,
        productId: String(variant?.productId),
        label: 'Old kaftan',
        quantity: 2,
        components: [],
      },
    ]);
  });
});

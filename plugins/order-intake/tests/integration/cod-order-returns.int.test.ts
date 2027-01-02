import { RequestTenantScope, TenantTransaction } from '@cod/plugin-tenancy';
import { createTwoBusinesses, PLUGIN_TEST_INITIAL_DATA, type TwoBusinesses } from '@cod/testing';
import { ProductVariantService, TransactionalConnection } from '@vendure/core';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { CodOrderRefundsReader, CodOrderReturnsReader, CodOrderReturnsWriter } from '../../index';
import type { ExchangeLink } from '../../infrastructure/cod-order-returns.writer';
import { projectionKit, storesOf } from './cod-order-projection-kit';
import { orderIntakeTestEnvironment } from './order-intake-test-plugins';
import { aVariant } from './order-mechanics-kit';

const BOOT_TIMEOUT_MS = 300_000;
const DISPATCHED_AT = new Date('2026-12-19T10:00:00.000Z');
const DELIVERED_AT = new Date('2026-12-20T10:00:00.000Z');

/** What returns and exchanges read and write of an order (P5.S3). */
describe('cod order returns reader and writer', () => {
  const { server, adminClient } = orderIntakeTestEnvironment(984, 'test-cod-order-returns');
  let fixtures: TwoBusinesses;
  let kit: ReturnType<typeof projectionKit>;
  const reader = (): CodOrderReturnsReader => server.app.get(CodOrderReturnsReader);
  const writer = (): CodOrderReturnsWriter => server.app.get(CodOrderReturnsWriter);

  beforeAll(async () => {
    await server.init({ initialData: PLUGIN_TEST_INITIAL_DATA, customerCount: 0 });
    fixtures = await createTwoBusinesses(adminClient);
    kit = projectionKit(server.app, 984_000);
  }, BOOT_TIMEOUT_MS);

  afterAll(async () => {
    await server.destroy();
  });

  it('reads the order with its lines, each by its own id, named as the store names it today', async () => {
    // Arrange
    const { a } = fixtures;
    const { id, orderId } = await kit.seedOrder(a, a.stores[1], { status: 'Delivered', total: 9_600 });
    const variantId = await aVariant(server.app, a.stores[1], 'Blue scarf', 4_550);
    await kit.sql('UPDATE cod_order_item SET "variantId" = $2 WHERE "codOrderId" = $1', [id, variantId]);
    await kit.sql(
      `UPDATE cod_order SET "assigneeId" = 42, "discountTotal" = 300,
         "dispatchedAt" = $2, "deliveredAt" = $3 WHERE id = $1`,
      [id, DISPATCHED_AT, DELIVERED_AT],
    );
    const [line] = await kit.sql<{ id: string; total: number }>(
      'SELECT id, "totalPrice" AS total FROM cod_order_item WHERE "codOrderId" = $1',
      [id],
    );

    // Act
    const found = await reader().find(await kit.scopeOf(a), storesOf(a), id, { names: true });

    // Assert
    expect(found).toEqual({
      id,
      orderId,
      createdAt: expect.any(Date) as Date,
      storeId: a.stores[1].id,
      assigneeId: '42',
      status: 'Delivered',
      ...{ total: 9_600, shippingPrice: 800, exchangeCredit: null, acceptedTotal: null, returnedCash: null },
      acceptanceId: null,
      acceptanceVersion: null,
      payoutState: null,
      dispatchedAt: DISPATCHED_AT,
      deliveredAt: DELIVERED_AT,
      returnedAt: null,
      lostAt: null,
      endId: null,
      exchangeOfOrderId: null,
      items: [
        {
          id: line?.id,
          itemId: line?.id,
          componentId: null,
          productId: '3',
          variantId,
          label: 'Blue scarf',
          pack: null,
          quantity: 2,
          total: 9_100,
          acceptedQuantity: null,
        },
      ],
    });
  });

  it('answers the products packed in a line in place of it, each with the pack it is in and its share', async () => {
    const { a } = fixtures;
    const [store] = a.stores;
    const { id } = await kit.seedOrder(a, store, { status: 'Delivered' });
    const pack = await aVariant(server.app, store, 'Summer pack', 2_400);
    const shirt = await aVariant(server.app, store, 'Packed shirt', 2_000);
    const cap = await aVariant(server.app, store, 'Packed cap', 1_000);
    await kit.sql('UPDATE cod_order_item SET "variantId" = $2 WHERE "codOrderId" = $1', [id, pack]);
    await kit.packInto(id, cap, 2);
    await kit.packInto(id, shirt, 4);
    const [line] = await kit.sql<{ id: string }>('SELECT id FROM cod_order_item WHERE "codOrderId" = $1', [id]);
    const scope = await kit.scopeOf(a);

    const named = await reader().find(scope, storesOf(a), id, { names: true });
    const unnamed = await reader().find(scope, storesOf(a), id);

    const contents = [
      { variantId: shirt, label: 'Packed shirt', quantity: 2 },
      { variantId: cap, label: 'Packed cap', quantity: 1 },
    ];
    const packed = {
      ...{ itemId: line?.id, productId: '4', total: 100 },
      pack: { variantId: pack, label: 'Summer pack', packs: 2, contents },
    };
    expect(named?.items).toMatchObject([
      { ...packed, variantId: shirt, label: 'Packed shirt', quantity: 4 },
      { ...packed, variantId: cap, label: 'Packed cap', quantity: 2 },
    ]);
    expect(named?.items.every((unit) => unit.id === unit.componentId)).toBe(true);
    expect(unnamed?.items).toMatchObject([
      { variantId: shirt, label: null, pack: { variantId: pack, label: null } },
      { variantId: cap, label: null, pack: { variantId: pack, label: null } },
    ]);
  });

  it('loads no variant under the lock for lines that have their product id, unless their names are asked', async () => {
    // Arrange
    const { a } = fixtures;
    const { id } = await kit.seedOrder(a, a.stores[0]);
    const variants = vi.spyOn(server.app.get(ProductVariantService), 'findByIds');
    const { ctx, businessId } = await kit.scopeOf(a);
    const read = (options: { lock: boolean; names?: boolean }) =>
      server.app
        .get(TenantTransaction)
        .run(ctx, { businessId }, (tx) =>
          reader().find(new RequestTenantScope(tx, businessId), storesOf(a), id, options),
        );

    // Act
    const locked = await read({ lock: true });
    const loadedUnnamed = variants.mock.calls.length;
    await read({ lock: true, names: true });

    // Assert
    expect(locked?.items).toMatchObject([{ productId: '3', label: null }]);
    expect([loadedUnnamed, variants.mock.calls.length]).toEqual([0, 1]);
    variants.mockRestore();
  });

  it("reads nothing of another business's order, an unreachable store's, or with no store", async () => {
    // Arrange
    const { a, b } = fixtures;
    const foreign = await kit.seedOrder(b, b.stores[0]);
    const hidden = await kit.seedOrder(a, a.stores[1]);
    const scope = await kit.scopeOf(a);

    // Act
    const answers = [
      await reader().find(scope, storesOf(a, b), foreign.id),
      await reader().find(scope, [a.stores[0].id], hidden.id),
      await reader().find(scope, [], hidden.id),
    ];

    // Assert
    expect(answers).toEqual([null, null, null]);
  });

  it('locks the order for the rest of the transaction when asked, and only then', async () => {
    // Arrange
    const { a } = fixtures;
    const { id } = await kit.seedOrder(a, a.stores[0]);
    const other = server.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    const locksIn = async (lock: boolean): Promise<boolean> => {
      const { ctx, businessId } = await kit.scopeOf(a);
      return server.app.get(TenantTransaction).run(ctx, { businessId }, async (tx) => {
        await reader().find(new RequestTenantScope(tx, businessId), storesOf(a), id, { lock });
        const free = (await other.query('SELECT id FROM cod_order WHERE id = $1 FOR UPDATE SKIP LOCKED', [
          id,
        ])) as unknown[];
        return free.length === 0;
      });
    };

    // Act
    const held = [await locksIn(true), await locksIn(false)];
    await other.release();

    // Assert
    expect(held).toEqual([true, false]);
  });

  it('links an exchange of an exchange without losing the first link', async () => {
    // Arrange
    const { a } = fixtures;
    const ids: string[] = [];
    for (let count = 0; count < 3; count += 1) ids.push((await kit.seedOrder(a, a.stores[0])).id);
    const [first = '', second = '', third = ''] = ids;
    const scope = await kit.scopeOf(a);

    // Act
    await writer().link(scope, { originalId: first, exchangeId: second, credit: 3_000, isCurrent: true });
    await writer().link(scope, { originalId: second, exchangeId: third, credit: 0, isCurrent: true });

    // Assert
    expect(await Promise.all(ids.map((id) => kit.rowOf(id)))).toMatchObject([
      { exchangeOfOrderId: null, exchangeSiblingOrderId: second, exchangeCredit: null },
      { exchangeOfOrderId: first, exchangeSiblingOrderId: third, exchangeCredit: 3_000 },
      { exchangeOfOrderId: second, exchangeSiblingOrderId: null, exchangeCredit: 0 },
    ]);
  });

  it('leaves the current exchange of the original alone when it links another one beside it', async () => {
    const { a } = fixtures;
    const ids: string[] = [];
    for (let count = 0; count < 3; count += 1) ids.push((await kit.seedOrder(a, a.stores[0])).id);
    const [first = '', current = '', beside = ''] = ids;
    const scope = await kit.scopeOf(a);

    await writer().link(scope, { originalId: first, exchangeId: current, credit: 3_000, isCurrent: true });
    await writer().link(scope, { originalId: first, exchangeId: beside, credit: 3_000, isCurrent: false });

    expect(await kit.rowOf(first)).toMatchObject({ exchangeSiblingOrderId: current });
    expect(await kit.rowOf(beside)).toMatchObject({ exchangeOfOrderId: first, exchangeCredit: 3_000 });
  });

  it('reads an order with every exchange before and after it, from any of them, and none of another business', async () => {
    const { a, b } = fixtures;
    const ids: string[] = [];
    for (let count = 0; count < 4; count += 1) ids.push((await kit.seedOrder(a, a.stores[0])).id);
    const [first = '', lost = '', second = '', third = ''] = ids;
    const scope = await kit.scopeOf(a);
    await writer().link(scope, { originalId: first, exchangeId: lost, credit: 3_000, isCurrent: true });
    await writer().link(scope, { originalId: first, exchangeId: second, credit: 2_000, isCurrent: true });
    await writer().link(scope, { originalId: second, exchangeId: third, credit: 0, isCurrent: true });
    await kit.sql(`UPDATE cod_order SET "orderNumber" = 'R-1' WHERE id = $1`, [first]);
    const refunds = server.app.get(CodOrderRefundsReader);

    const alone = (await kit.seedOrder(a, a.stores[0])).id;
    const familiesAsked = [[first], [lost], [third], [third, alone, lost]];

    for (const asked of familiesAsked) {
      const family = (await refunds.familiesOf(scope, asked)).get(asked[0] ?? '');
      expect(family?.map(({ id, exchangeCredit }) => [id, exchangeCredit])).toEqual([
        [first, null],
        [lost, 3_000],
        [second, 2_000],
        [third, 0],
      ]);
    }
    const together = await refunds.familiesOf(scope, [third, alone]);
    expect(together.get(alone)?.map(({ id }) => id)).toEqual([alone]);
    expect(await refunds.familiesOf(await kit.scopeOf(b), [first])).toEqual(new Map());
    expect([...(await refunds.numbersOf(scope, [first, lost]))].sort()).toEqual([
      [first, 'R-1'],
      [lost, null],
    ]);
    expect(await refunds.numbersOf(await kit.scopeOf(b), [first])).toEqual(new Map());
  });

  /** Links inside the caller's transaction, as the exchange does; it rolls back when the writer throws. */
  const linkInTransaction = async (link: ExchangeLink): Promise<void> => {
    const { ctx, businessId } = await kit.scopeOf(fixtures.a);
    await server.app
      .get(TenantTransaction)
      .run(ctx, { businessId }, (tx) => writer().link(new RequestTenantScope(tx, businessId), link));
  };

  it('refuses to link an order of another business, on either side, and changes neither order', async () => {
    // Arrange
    const { a, b } = fixtures;
    const { id } = await kit.seedOrder(a, a.stores[0]);
    const { id: foreign } = await kit.seedOrder(b, b.stores[0]);
    const before = [await kit.rowOf(id), await kit.rowOf(foreign)];

    // Act
    const links = [
      { originalId: foreign, exchangeId: id, credit: 1, isCurrent: true },
      { originalId: id, exchangeId: foreign, credit: 1, isCurrent: true },
    ];

    // Assert
    for (const link of links) await expect(linkInTransaction(link)).rejects.toThrow(foreign);
    expect([await kit.rowOf(id), await kit.rowOf(foreign)]).toEqual(before);
  });

  it('never changes the credit of a linked exchange, nor links an order to itself (D5315)', async () => {
    // Arrange
    const { a } = fixtures;
    const ids: string[] = [];
    for (let count = 0; count < 3; count += 1) ids.push((await kit.seedOrder(a, a.stores[0])).id);
    const [original = '', exchange = '', other = ''] = ids;
    await linkInTransaction({ originalId: original, exchangeId: exchange, credit: 3_000, isCurrent: true });
    const before = await Promise.all(ids.map((id) => kit.rowOf(id)));

    // Act
    const refused = [
      { originalId: original, exchangeId: exchange, credit: 500, isCurrent: true },
      { originalId: other, exchangeId: exchange, credit: 500, isCurrent: true },
      { originalId: other, exchangeId: other, credit: 500, isCurrent: true },
    ];

    // Assert
    for (const link of refused) await expect(linkInTransaction(link)).rejects.toThrow(link.exchangeId);
    expect(await Promise.all(ids.map((id) => kit.rowOf(id)))).toEqual(before);
  });
});

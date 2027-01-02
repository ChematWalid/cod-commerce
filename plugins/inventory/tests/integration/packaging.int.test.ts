import { randomUUID } from 'node:crypto';
import type { PackagingView } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { stockApiKit } from './stock-api-kit';
import { stockSuite } from './stock-kit';

const suite = stockSuite(1020);
const kit = dispatchKit(suite);
const stock = stockApiKit(kit);
const sql = <T>(statement: string, parameters: unknown[]) => kit.api().sql<T>(statement, parameters);

describe('the packaging of a store', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(suite.fixtures.a));

  const viewOf = async (id: string) =>
    ((await stock.packagings()).body['packages'] as PackagingView[]).find((packaging) => packaging.id === id);
  const movementsOf = (id: string) =>
    sql<Record<string, unknown>>(
      `SELECT reason, bucket, direction, quantity, "unitCost", "variantId", "productId", "itemSku", "itemName"
       FROM inventory_movement WHERE "packagingId" = $1 ORDER BY "recordedAt", id`,
      [id],
    );
  const eventsOf = async (id: string) =>
    (
      await sql<{ payload: Record<string, unknown> }>(
        `SELECT payload FROM outbox_event WHERE topic = 'stock.movement_recorded' AND "aggregateId" = $1
         ORDER BY "createdAt", id`,
        [id],
      )
    ).map(({ payload }) => payload);

  it('is bought as an item of type package, with its price, in the same journal as the goods', async () => {
    const id = await stock.packaged();

    expect(await movementsOf(id)).toEqual([
      {
        ...{ reason: 'received', bucket: 'shelf', direction: 'in', quantity: 10, unitCost: 50 },
        ...{ variantId: null, productId: null, itemSku: null, itemName: 'Small box' },
      },
    ]);
    expect(await eventsOf(id)).toMatchObject([
      { itemType: 'package', itemId: id, productId: null, reason: 'received', quantity: 10, unitCost: 50 },
    ]);
  });

  it('counts once for a repeated request', async () => {
    const id = await stock.packaged();
    const key = randomUUID();
    const body = { delta: -3, reason: 'theft_or_loss' };

    const statuses = [await stock.adjustPackaging(id, body, key), await stock.adjustPackaging(id, body, key)];

    expect(statuses.map(({ status }) => status)).toEqual([204, 204]);
    expect(await viewOf(id)).toMatchObject({ available: 7 });
    expect(await movementsOf(id)).toHaveLength(2);
  });

  it('loses no correction when two are made at once', async () => {
    const id = await stock.packaged();

    const answers = await Promise.all(
      [1, 2, 3, 4].map((delta) => stock.adjustPackaging(id, { delta, reason: 'correction' })),
    );

    expect(answers.map(({ status }) => status)).toEqual([204, 204, 204, 204]);
    expect(await viewOf(id)).toMatchObject({ available: 20 });
  });

  it.each([
    ['more than there are', { delta: -11, reason: 'correction' }, 409, 'inventory.not-enough-on-shelf'],
    ['a reason only orders have', { delta: -1, reason: 'order_dispatched' }, 422, 'inventory.invalid-input'],
  ])('refuses %s and writes nothing', async (_case, body, status, code) => {
    const id = await stock.packaged();
    const before = await stock.writtenIn(suite.fixtures.a);

    const answer = await stock.adjustPackaging(id, body);

    expect([answer.status, answer.body['code']]).toEqual([status, code]);
    expect(await stock.writtenIn(suite.fixtures.a)).toEqual(before);
  });

  it('may have the name of another, and shows the products that still exist', async () => {
    const { productId } = await stock.productOf('Boxed');
    const [first, second] = [await stock.packaged({ productIds: [productId] }), await stock.packaged()];

    await sql('UPDATE product SET "deletedAt" = now() WHERE id = $1', [productId]);

    expect(first).not.toBe(second);
    expect((await viewOf(first))?.products).toEqual([]);
  });

  it.each([
    ['both a variant and a packaging', '1, 1, 1'],
    ['neither', 'NULL, NULL, NULL'],
  ])('has no journal row of %s', async (_case, ids) => {
    const { businessId, stores } = suite.fixtures.a;
    const insert = sql(
      `INSERT INTO inventory_movement ("businessId", "storeId", "recordedAt", id, "variantId", "productId", "packagingId",
         "itemName", bucket, direction, quantity, reason)
       VALUES ($1, $2, now(), 1, ${ids}, 'x', 'shelf', 'in', 1, 'received')`,
      [businessId, stores[0].id],
    );

    await expect(insert).rejects.toThrow('CHK_inventory_movement_item');
  });
});

import { businessDaySql } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { stockLostSql } from '../../index';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(887);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const stock = stockApiKit(dispatching);

const SQL = stockLostSql({ business: '$1', from: '$2', before: '$3' });
const HOUR_MS = 3_600_000;

interface Line {
  readonly storeId: string;
  readonly productId: string | null;
  readonly line: string;
  readonly day: string;
  readonly amount: string;
  readonly splitBy: string | null;
  readonly detail: string | null;
  readonly isUnknown: boolean;
}

describe('stock lost or given away as a profit line', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(kit.a()));

  const linesOf = ({ businessId }: BusinessFixture, from = Date.now() - HOUR_MS, before = Date.now() + HOUR_MS) =>
    kit.sql<Line>(SQL, [businessId, new Date(from), new Date(before)]);
  const productOf = async (variantId: string): Promise<string> =>
    (await kit.sql<{ id: string }>('SELECT "productId"::text AS id FROM product_variant WHERE id = $1', [variantId]))[0]
      ?.id ?? '';
  const linesOfVariant = async (variantId: string): Promise<Line[]> => {
    const productId = await productOf(variantId);
    return (await linesOf(kit.a())).filter((line) => line.productId === productId);
  };
  const amountsOf = async (variantId: string): Promise<number[]> =>
    (await linesOfVariant(variantId)).map(({ amount }) => Number(amount)).sort((one, other) => one - other);
  const adjusted = async (itemId: string, delta: number, reason: string): Promise<void> => {
    const answer = await stock.adjust(itemId, { delta, reason });
    expect(answer.status, answer.text).toBe(200);
  };

  it.each(['theft_or_loss', 'promotion_or_gift', 'damaged'])(
    '%s costs its units, and gives them back',
    async (reason) => {
      const { variantId, itemId } = await kit.counted(`Gone: ${reason}`);

      await adjusted(itemId, -3, reason);
      await adjusted(itemId, 1, reason);

      expect(await amountsOf(variantId)).toEqual([-2_700, 900]);
    },
  );

  it('tells the store, the day, the product and the price the units had then', async () => {
    const { variantId, itemId } = await kit.counted('Stolen before the price rose');
    await adjusted(itemId, -2, 'theft_or_loss');
    await stock.edit(itemId, { price: 1_500 });
    const [recorded] = await kit.sql<{ day: string }>(
      `SELECT ${businessDaySql('"recordedAt"')} AS day FROM inventory_movement
       WHERE "variantId" = $1 AND reason = 'theft_or_loss'`,
      [variantId],
    );

    expect(await linesOfVariant(variantId)).toEqual([
      {
        ...{ storeId: kit.a().stores[0].id, codOrderId: null, itemId: null, returnId: null, adId: null },
        ...{ packagingId: null },
        ...{ line: 'stock-lost', day: recorded?.day, amount: '-1800', isUnknown: false },
        ...{ productId: await productOf(variantId), splitBy: null, detail: null },
      },
    ]);
  });

  it('counts 0 for units without a price, and says it is not known', async () => {
    const { variantId, itemId } = await kit.counted('Stolen without a price', { price: null });

    await adjusted(itemId, -1, 'theft_or_loss');

    expect(await linesOfVariant(variantId)).toMatchObject([{ amount: '0', isUnknown: true }]);
  });

  it('has no row for units bought, counted, corrected, moved, sent or back from an order', async () => {
    const { variantId, itemId } = await kit.counted('Everything else');
    await adjusted(itemId, 2, 'received');
    await adjusted(itemId, -1, 'correction');
    await adjusted(itemId, 3, 'stock_count');
    const toLocationId = await stock.located({ name: 'Shop' });
    const fromLocationId = kit.a().stores[0].id;
    const moved = await stock.transfer({ variantId, fromLocationId, toLocationId, quantity: 1 });
    const { order, parcelId } = await kit.sentAndHeard(variantId, 3);
    await kit.hear(parcelId, 'returned', { source: 'staff', actorId: 1 });
    await kit.cameBack(order, 3, { arrived: 2, damaged: 1 });

    expect(moved.status, moved.text).toBeLessThan(300);
    expect(await amountsOf(variantId)).toEqual([]);
  });

  it('starts with the first instant of the range and ends before the last', async () => {
    const { itemId, variantId } = await kit.counted('On the edge');
    await adjusted(itemId, -1, 'theft_or_loss');
    const [row] = await kit.sql<{ at: Date }>(
      `SELECT "recordedAt" AS at FROM inventory_movement WHERE "variantId" = $1 AND reason = 'theft_or_loss'`,
      [variantId],
    );
    const at = row?.at.getTime() ?? 0;
    const productId = await productOf(variantId);
    const countIn = async (from: number, before: number) =>
      (await linesOf(kit.a(), from, before)).filter((line) => line.productId === productId).length;

    expect([await countIn(at, at + 1), await countIn(at - 1, at)]).toEqual([1, 0]);
  });

  it('counts half past eleven at night in UTC on the next day of the business', async () => {
    const [row] = await kit.sql<{ late: string; early: string }>(
      `SELECT ${businessDaySql(`'2026-12-31T23:30:00Z'::timestamptz`)} AS late,
         ${businessDaySql(`'2026-12-31T22:30:00Z'::timestamptz`)} AS early`,
    );

    expect(row).toEqual({ late: '2027-01-01', early: '2026-12-31' });
  });

  it("holds nothing of another business's", async () => {
    await stock.asOwnerOf(kit.b());
    const { itemId } = await kit.counted('Stolen from B', { price: 50 });
    const before = await linesOf(kit.a());

    await adjusted(itemId, -1, 'theft_or_loss');
    const ofB = await linesOf(kit.b());
    await stock.asOwnerOf(kit.a());

    expect(ofB.map(({ storeId, amount }) => [storeId, amount])).toEqual([[kit.b().stores[0].id, '-50']]);
    expect(await linesOf(kit.a())).toHaveLength(before.length);
  });
});

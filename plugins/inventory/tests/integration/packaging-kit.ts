import { expect } from 'vitest';
import type { ConfirmedOrder } from '../../../carriers/tests/integration/dispatch-kit';
import { packagingCostSql } from '../../index';
import type { orderStockKit } from './order-stock-kit';
import type { stockApiKit } from './stock-api-kit';

const COST_SQL = packagingCostSql({ business: '$1', from: '$2', before: '$3' });

export function packagingKit(kit: ReturnType<typeof orderStockKit>, stock: ReturnType<typeof stockApiKit>) {
  const productIdOf = async (variantId: string): Promise<string> =>
    (
      await kit.sql<{ productId: string }>(
        'SELECT "productId"::text AS "productId" FROM product_variant WHERE id = $1',
        [variantId],
      )
    )[0]?.productId ?? '';
  const boxFor = async (variantIds: readonly string[], more: object = {}): Promise<string> => {
    const productIds: string[] = [];
    for (const variantId of variantIds) productIds.push(await productIdOf(variantId));
    return stock.packaged({ productIds, ...more });
  };
  const boxed = async (title: string) => {
    const goods = await kit.counted(title);
    return { ...goods, productId: await productIdOf(goods.variantId), box: await boxFor([goods.variantId]) };
  };
  const changed = async (box: string, change: object): Promise<void> => {
    const answer = await stock.editPackaging(box, change);
    expect(answer.status, answer.text).toBe(204);
  };

  const countsOf = async (box: string) => {
    const [row] = await kit.sql<{ availableQty: number; damagedQty: number }>(
      'SELECT "availableQty", "damagedQty" FROM packaging WHERE id = $1',
      [box],
    );
    return [row?.availableQty, row?.damagedQty];
  };
  const movesOf = async (box: string) =>
    (
      await kit.sql<{ reason: string }>(
        `SELECT reason FROM inventory_movement WHERE "packagingId" = $1 AND "codOrderId" IS NOT NULL
         ORDER BY "recordedAt", id`,
        [box],
      )
    ).map(({ reason }) => reason);
  const costsOf = async ({ codOrderId }: ConfirmedOrder, from = '-infinity', before = 'infinity') => {
    const { businessId } = kit.a();
    const rows = await kit.sql<Record<string, unknown>>(`SELECT * FROM (${COST_SQL}) cost WHERE "codOrderId" = $4`, [
      ...[businessId, from, before, codOrderId],
    ]);
    return rows.map(({ day, amount, isUnknown, returnId }) => ({ day, amount: Number(amount), isUnknown, returnId }));
  };
  const amountsOf = async (order: ConfirmedOrder) => (await costsOf(order)).map(({ amount }) => amount);

  return { boxFor, boxed, changed, countsOf, movesOf, costsOf, amountsOf };
}

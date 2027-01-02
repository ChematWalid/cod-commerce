import type { BusinessFixture } from '@cod/testing';
import type { FinanceKit } from './finance-kit';

const LINE_SQL = `INSERT INTO cod_order_item
  SELECT (jsonb_populate_record(line, jsonb_build_object('id', $2::text, 'variantId', $3::text, 'quantity', $4::int,
    'totalPrice', line."unitPrice" * $4::int))).*
  FROM cod_order_item line WHERE line."codOrderId" = $1 LIMIT 1`;

export function sentGoodsKit({ sql, newId }: Pick<FinanceKit, 'sql' | 'newId'>) {
  async function sentFor(
    business: BusinessFixture,
    codOrderId: string,
    goods: readonly (readonly [number, number | null])[],
  ) {
    const [{ id: storeId }] = business.stores;
    const lineIds: string[] = [];
    for (const [outQty, unitCost] of goods) {
      const [variantId, isCounted] = [newId(), unitCost !== null];
      await sql(`INSERT INTO product_variant (id, sku, "trackInventory") VALUES ($1, 'SEEDED', 'FALSE')`, [variantId]);
      const lineId = newId();
      await sql(LINE_SQL, [codOrderId, lineId, variantId, outQty]);
      lineIds.push(lineId);
      await sql('INSERT INTO inventory_item ("businessId", "storeId", id, "variantId") VALUES ($1, $2, $3, $4)', [
        ...[business.businessId, storeId, newId(), variantId],
      ]);
      await sql(
        `INSERT INTO goods_out ("businessId", "storeId", id, "codOrderId", "variantId", "outQty", "unitCost", "isCounted",
           "countedVariantId") VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)`,
        [
          ...[business.businessId, storeId, newId(), codOrderId, variantId, outQty, unitCost, isCounted],
          isCounted ? variantId : null,
        ],
      );
    }
    await sql('DELETE FROM cod_order_item WHERE "codOrderId" = $1 AND id <> ALL($2::bigint[])', [codOrderId, lineIds]);
  }
  return { sentFor };
}

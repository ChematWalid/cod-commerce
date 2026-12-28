import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { INVENTORY_TOTALS_SQL } from '../../infrastructure/inventory-totals.reader';
import { orderStockKit, orderStockSuite } from './order-stock-kit';

const suite = orderStockSuite(1009);
const orders = orderEditKit(suite);
const kit = orderStockKit(suite, dispatchKit(suite, orders), orders);

const DELIVERED = 5_000;

interface PlanNode {
  readonly 'Relation Name'?: string;
  readonly 'Actual Rows': number;
  readonly 'Actual Loops': number;
  readonly 'Rows Removed by Filter'?: number;
  readonly Plans?: readonly PlanNode[];
}

const rowsRead = (node: PlanNode, table: string): number => {
  const { 'Actual Rows': rows, 'Actual Loops': loops, 'Rows Removed by Filter': removed = 0 } = node;
  const own = node['Relation Name'] === table ? (rows + removed) * loops : 0;
  return (node.Plans ?? []).reduce((sum, child) => sum + rowsRead(child, table), own);
};

describe('the stock totals of a business with many delivered orders', { timeout: TEST_TIMEOUT_MS }, () => {
  it('read only the orders whose goods may be at a carrier, and are the same as before', async () => {
    const { variantId } = await kit.counted('Often sold');
    const order = await kit.ordered(variantId);
    await kit.handed(order);
    await kit.consume(order);
    const before = await kit.totalsOf();
    const copy = `'id', 900000000000 + n, 'codOrderId', 900000000000 + n, 'movementId', 1000000000 + n`;
    await kit.sql(`
      SET LOCAL session_replication_role = replica;
      INSERT INTO cod_order SELECT (jsonb_populate_record(o, jsonb_build_object(${copy}, 'orderId', 1000000000 + n,
        'orderNumber', NULL, 'quoteHash', NULL, 'status', 'Delivered', 'deliveredAt', now()))).*
        FROM cod_order o, generate_series(1, ${String(DELIVERED)}) n WHERE o.id = ${order.codOrderId};
      INSERT INTO goods_move SELECT (jsonb_populate_record(m, jsonb_build_object(${copy}))).*
        FROM goods_move m, generate_series(1, ${String(DELIVERED)}) n WHERE m."codOrderId" = ${order.codOrderId};
      ANALYZE cod_order;
      ANALYZE goods_move;`);

    const [explained] = await kit.sql<{ 'QUERY PLAN': readonly { Plan: PlanNode }[] }>(
      `EXPLAIN (ANALYZE, FORMAT JSON) ${INVENTORY_TOTALS_SQL}`,
      [kit.a().businessId, null],
    );
    const plan = explained?.['QUERY PLAN'][0]?.Plan;

    expect(await kit.totalsOf()).toEqual(before);
    if (plan === undefined) throw new Error('no plan');
    expect(rowsRead(plan, 'cod_order')).toBeLessThan(100);
    expect(rowsRead(plan, 'goods_move')).toBeLessThan(100);
  });
});

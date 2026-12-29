import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { INVENTORY_TOTALS_SQL } from '../../infrastructure/inventory-totals.reader';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { planOf, rowsRead } from './plan-kit';

const suite = orderStockSuite(1009);
const orders = orderEditKit(suite);
const kit = orderStockKit(suite, dispatchKit(suite, orders), orders);

const DELIVERED = 5_000;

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

    const plan = await planOf(kit.sql, [INVENTORY_TOTALS_SQL, [kit.a().businessId, null]]);

    expect(await kit.totalsOf()).toEqual(before);
    expect(rowsRead(plan, 'cod_order')).toBeLessThan(100);
    expect(rowsRead(plan, 'goods_move')).toBeLessThan(100);
  });
});

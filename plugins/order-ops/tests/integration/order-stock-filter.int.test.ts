import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { PermissionKey } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { aTrackedVariant, aVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { shortOrdersPlan } from '../../../order-intake/tests/integration/short-orders-plan-kit';
import { dispatchStockKit } from './dispatch-stock-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit } from './order-edit-kit';
import { fileRowsOf } from './order-export-kit';
import { fieldsOf, type RestAnswer } from './settings-api-kit';

const suite = orderActionsSuite(1015, 'test-order-stock-filter', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const dispatch = orderDispatchKit(suite, kit);
const { confirmedOf, recount } = dispatchStockKit(suite, kit, dispatch);

const SHORT_LIST = '/orders?tab=all&stock=short&limit=100';
const REFUSED = [403, 'order-ops.list-store-refused'];
const WITHOUT_WARNINGS: readonly PermissionKey[] = ['orders.view', 'orders.view-all'];
const DELIVERED = 5_000;
const PLAN_TIMEOUT_MS = 120_000;

describe('the short on stock filter', () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];
  const get = (path: string) => kit.http().rest('GET', path);
  const exported = (body: object) => kit.http().rest('POST', '/orders/export', { storeId: store().id, ...body });
  const idsOf = (answer: RestAnswer): unknown[] =>
    (fieldsOf(answer)['items'] as { id: unknown }[]).map(({ id }) => id).sort();
  const codeOf = (answer: RestAnswer) => [answer.status, fieldsOf(answer)['code']];
  let short: Awaited<ReturnType<typeof confirmedOf>>;
  let shipped: Awaited<ReturnType<typeof confirmedOf>>;

  beforeAll(async () => {
    const scarce = await aTrackedVariant(suite.app, store(), 'Scarce', { listPrice: 900, stockOnHand: 10 });
    const plenty = await aTrackedVariant(suite.app, store(), 'Plenty', { listPrice: 900, stockOnHand: 10 });
    const uncounted = await aVariant(suite.app, store(), 'Never counted', 900);
    [shipped, short] = [await confirmedOf(scarce, 5), await confirmedOf(scarce, 5)];
    await confirmedOf(plenty, 5);
    await confirmedOf(uncounted, 50);
    const fulfilmentId = await dispatch.opened(a(), shipped);
    await dispatch.ship(a(), { ...shipped, fulfilmentId });
    await recount(scarce, 1);
  });

  it('lists only open orders lacking units', async () => {
    await kit.http().asOwner(a());
    const own = await get(SHORT_LIST);
    await kit.http().asOwner(suite.fixtures.b);
    const foreign = await get(SHORT_LIST);

    expect([own.status, idsOf(own)]).toEqual([200, [short.codOrderId]]);
    expect([foreign.status, idsOf(foreign)]).toEqual([200, []]);
  });

  it('exports the same orders', async () => {
    await kit.http().asOwner(a());

    const answer = await exported({
      scope: 'all',
      query: { tab: 'all', stock: 'short' },
      template: 'delivery-sheet',
      format: 'csv',
    });

    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    expect(fieldsOf(answer)).toMatchObject({ status: 'done', rowCount: 1 });
    const [, ...rows] = await fileRowsOf(suite.app, String(fieldsOf(answer)['downloadUrl']), 'csv');
    expect(rows).toHaveLength(1);
  });

  it('is refused in the list and the export without orders.stock-warnings.view', async () => {
    await kit.http().asMember(a(), WITHOUT_WARNINGS);

    const list = await get(SHORT_LIST);
    const file = await exported({
      scope: 'all',
      query: { tab: 'all', stock: 'short' },
      template: 'delivery-sheet',
      format: 'csv',
    });

    expect(codeOf(list)).toEqual(REFUSED);
    expect(codeOf(file)).toEqual(REFUSED);
  });

  it('shows an agent only their assigned orders', async () => {
    const agentId = await kit.http().asMember(a(), ['orders.view', 'orders.stock-warnings.view']);
    const before = await get(SHORT_LIST);
    await kit.http().sql('UPDATE cod_order SET "assigneeId" = $1 WHERE id = $2', [agentId, short.codOrderId]);

    const after = await get(SHORT_LIST);

    expect([idsOf(before), idsOf(after)]).toEqual([[], [short.codOrderId]]);
  });

  it(
    'reads the open orders through their index, never whole tables, however many were delivered',
    async () => {
      await kit.http().sql(`
        SET LOCAL session_replication_role = replica;
        INSERT INTO cod_order SELECT (jsonb_populate_record(o, jsonb_build_object('id', 900000000000 + n,
          'orderId', 1000000000 + n, 'orderNumber', NULL, 'quoteHash', NULL, 'status', 'Delivered'))).*
          FROM cod_order o, generate_series(1, ${String(DELIVERED)}) n WHERE o.id = ${shipped.codOrderId};
        INSERT INTO order_line SELECT (jsonb_populate_record(l, jsonb_build_object('id', 1000000000 + n,
          'orderId', 1000000000 + n))).*
          FROM order_line l, generate_series(1, ${String(DELIVERED)}) n WHERE l."orderId" = ${shipped.orderId};
        INSERT INTO stock_movement SELECT (jsonb_populate_record(m, jsonb_build_object('id', 1000000000 + n,
          'orderLineId', 1000000000 + n))).*
          FROM stock_movement m, generate_series(1, ${String(DELIVERED)}) n
          WHERE m.id = (SELECT min(id) FROM stock_movement WHERE type = 'SALE');
        ANALYZE cod_order; ANALYZE order_line; ANALYZE stock_movement;`);

      const http = kit.http();
      const plan = await shortOrdersPlan((...query) => http.sql(...query), a().businessId, [store().id]);

      for (const table of ['cod_order', 'cod_order_item', 'order_line', 'stock_movement']) {
        expect(plan.scannedWhole).not.toContain(table);
        expect(plan.rowsRead(table), table).toBeLessThan(200);
      }
    },
    PLAN_TIMEOUT_MS,
  );
});

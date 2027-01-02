import type { PermissionKey, StockVariantView } from '@cod/shared';
import { afterEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { OpenShipmentsQuery, openShipmentsStatement } from '../../infrastructure/open-shipments.query';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { parcelDoubtKit } from './parcel-doubt-kit';
import { mostRowsInAStep, planOf } from './plan-kit';
import { stockApiKit } from './stock-api-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(453);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const reads = stockReadsKit(dispatching);
const { settle, inDoubt } = parcelDoubtKit(suite, dispatching, kit);

const SOLD_BEFORE = 5_000;
const NOT_FINISHED = 20;
const FEW_ROWS = 200;
const VIEW_STOCK: PermissionKey = 'inventory.stock.view';
const numberOf = async (order: ConfirmedOrder) => String((await dispatching.orderRowOf(order))['orderNumber']);

describe('the units a carrier may have, on the stock page (D6145)', { timeout: TEST_TIMEOUT_MS }, () => {
  const listed = async (variantId: string): Promise<StockVariantView | undefined> =>
    (await reads.listed()).find((variant) => variant.variantId === variantId);

  afterEach(() => stock.asOwnerOf(kit.a()));

  it('are told apart with their order, beside the shelf and the units at carriers, until someone answers', async () => {
    const { variantId, order, parcelId } = await inDoubt('Two in doubt');
    const sent = await kit.counted('Sent beside');
    await kit.handed(await kit.ordered(sent.variantId));

    const during = await listed(variantId);
    const ofSent = await listed(sent.variantId);
    await settle(order, { parcelId, answer: 'neverSent' });

    expect(during).toMatchObject({
      onHand: 3,
      atCarrier: 2,
      inDoubt: [{ units: 2, orderNumber: await numberOf(order) }],
    });
    expect(ofSent).not.toHaveProperty('inDoubt');
    expect(await listed(variantId)).not.toHaveProperty('inDoubt');
  });

  it('come with the answer of an adjustment', async () => {
    const { itemId, order } = await inDoubt('Counted in doubt');

    const counted = await stock.adjust(itemId, { delta: -1, reason: 'theft_or_loss' });

    expect(counted.body).toMatchObject({ onHand: 2, inDoubt: [{ units: 2, orderNumber: await numberOf(order) }] });
  });

  it.each([
    ['holds no order permission', []],
    ['sees assigned orders only', ['orders.view']],
  ] as const)('keep the order number from a member who %s', async (who, grants) => {
    const { variantId, order } = await inDoubt(`Hidden from one who ${who}`);
    await dispatching.api().asMember(kit.a(), [VIEW_STOCK, ...grants]);

    const answer = await reads.ask('/inventory');
    const seen = await listed(variantId);

    expect(seen?.inDoubt).toEqual([{ units: 2, orderNumber: null }]);
    expect(answer.text).not.toContain(await numberOf(order));
  });

  it('are found, for the page and for a count, without reading every sale of a product often sold', async () => {
    const { variantId, order } = await inDoubt('Often sold');
    const copied = (id: string) => `'id', 1000000000 + n, '${id}', 1000000000 + n`;
    await kit.sql(`
      SET LOCAL session_replication_role = replica;
      INSERT INTO cod_order SELECT copy.*
        FROM cod_order o, generate_series(1, ${String(SOLD_BEFORE)}) n, LATERAL jsonb_populate_record(o,
          jsonb_build_object(${copied('orderId')}, 'orderNumber', NULL, 'quoteHash', NULL,
            'status', CASE WHEN n <= ${String(NOT_FINISHED)} THEN 'Confirmed' ELSE 'Delivered' END)) copy
        WHERE o.id = ${order.codOrderId};
      INSERT INTO order_line SELECT (jsonb_populate_record(l, jsonb_build_object(${copied('orderId')}))).*
        FROM order_line l, generate_series(1, ${String(SOLD_BEFORE)}) n WHERE l."productVariantId" = ${variantId};
      INSERT INTO order_line_reference SELECT (jsonb_populate_record(r, jsonb_build_object(${copied('orderLineId')},
        'fulfillmentId', 1000000000 + n))).*
        FROM order_line_reference r, generate_series(1, ${String(SOLD_BEFORE)}) n
        WHERE r."orderLineId" IN (SELECT id FROM order_line WHERE "orderId" = ${order.orderId});
      INSERT INTO fulfillment SELECT (jsonb_populate_record(f, jsonb_build_object('id', 1000000000 + n,
        'state', 'Delivered'))).*
        FROM fulfillment f, generate_series(1, ${String(SOLD_BEFORE)}) n WHERE f.id = (SELECT max(id) FROM fulfillment);
      ANALYZE cod_order;
      ANALYZE order_line;
      ANALYZE order_line_reference;
      ANALYZE fulfillment;`);

    const scope = await dispatching.api().scopeOf(kit.a());
    const plan = await planOf(kit.sql, openShipmentsStatement(scope, [kit.storeOf(kit.a()).id], [variantId]));

    expect((await listed(variantId))?.inDoubt).toMatchObject([{ units: 2 }]);
    expect(mostRowsInAStep(plan)).toBeGreaterThan(NOT_FINISHED);
    expect(mostRowsInAStep(plan)).toBeLessThan(FEW_ROWS);
  });

  it('are never told to another business', async () => {
    const { variantId, order } = await inDoubt('Theirs');
    const query = suite.app.get(OpenShipmentsQuery);
    const askedAs = async (business: ReturnType<typeof kit.a>) => {
      const scope = await dispatching.api().scopeOf(business);
      return query.openOrAnswered(scope, [kit.storeOf(kit.a()).id], [variantId]);
    };

    expect(await askedAs(kit.a())).toMatchObject([
      {
        variantId,
        units: 2,
        codOrderId: order.codOrderId,
        isInDoubt: true,
        parcel: { company: expect.any(String) as string },
      },
    ]);
    expect(await askedAs(kit.b())).toEqual([]);
  });
});

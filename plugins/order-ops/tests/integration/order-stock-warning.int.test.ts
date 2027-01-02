import { OrderStockReader } from '@cod/plugin-order-intake';
import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { requestContextOf } from '@cod/plugin-tenancy';
import type { PermissionKey } from '@cod/shared';
import { StockLevel, TransactionalConnection } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { aTrackedVariant, aVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { dispatchStockKit } from './dispatch-stock-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit } from './order-edit-kit';
import { orderProcessKit, type PlacedOrder } from './order-process-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(1014, 'test-order-stock-warning', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const buyers = orderProcessKit(suite);
const dispatch = orderDispatchKit(suite, kit);
const { recount } = dispatchStockKit(suite, kit, dispatch);
const goods = packGoodsKit(suite);

const SHORT = 'stock.short';
const READS_ALL: readonly PermissionKey[] = ['orders.view', 'orders.view-all'];
const CONFIRMS: readonly PermissionKey[] = [...READS_ALL, 'orders.confirm'];

describe('the stock warning of an order', () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];
  const get = (path: string) => kit.http().rest('GET', path);
  const lookAhead = ({ codOrderId }: PlacedOrder) => get(`/orders/${codOrderId}/pre-confirm`);
  const confirm = ({ codOrderId }: PlacedOrder) => kit.rest('POST', `/orders/confirm/${codOrderId}`);
  const stockOf = ({ codOrderId }: PlacedOrder) => get(`/orders/${codOrderId}/stock`);
  const warningOf = (name: string) => ({ checkId: 'stock', message: SHORT, lines: [name] });

  const twoOrdersOfFiveOnAShelfOfFive = async (name: string) => {
    const variantId = await aTrackedVariant(suite.app, store(), name, { listPrice: 900, stockOnHand: 10 });
    const orders = [await buyers.place(store(), variantId, 5), await buyers.place(store(), variantId, 5)] as const;
    await recount(variantId, 5);
    return { variantId, orders };
  };

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('warns and still confirms', async () => {
    const { orders } = await twoOrdersOfFiveOnAShelfOfFive('Warned shawl');
    await kit.http().asOwner(a());

    const ahead = await lookAhead(orders[0]);
    const confirmed = await confirm(orders[0]);

    expect([ahead.status, ahead.body]).toEqual([200, { warnings: [warningOf('Warned shawl')] }]);
    expect(confirmed.status).toBe(200);
    expect(fieldsOf(confirmed)).toMatchObject({ status: 'confirmed', warnings: [warningOf('Warned shawl')] });
  });

  it('names the product as it was called when the order was placed', async () => {
    const { variantId, orders } = await twoOrdersOfFiveOnAShelfOfFive('Name on the order');
    await kit.http().sql('UPDATE product_variant_translation SET name = $2 WHERE "baseId" = $1', [variantId, 'Newer']);
    await kit.http().asOwner(a());

    expect((await lookAhead(orders[0])).body).toEqual({ warnings: [warningOf('Name on the order')] });
  });

  it('warns for both of two orders of 5 on a shelf of 5; the first leaves, then the second can not', async () => {
    const { orders } = await twoOrdersOfFiveOnAShelfOfFive('Promised twice');
    await kit.http().asOwner(a());

    const ahead = [await lookAhead(orders[0]), await lookAhead(orders[1])];
    for (const order of orders) await confirm(order);
    const openings = [];
    for (const order of orders) openings.push(await dispatch.open(a(), { ...order, storeId: store().id }));

    for (const { body } of ahead) expect(body).toEqual({ warnings: [warningOf('Promised twice')] });
    expect(openings).toMatchObject([{ kind: 'opened' }, { kind: 'refused', reason: 'stockShort' }]);
  });

  it('says in the bulk answer which confirmed orders are short, over REST and GraphQL', async () => {
    const { orders } = await twoOrdersOfFiveOnAShelfOfFive('Bulk confirmed');
    await kit.http().asOwner(a());
    const warnings = [warningOf('Bulk confirmed')];

    const rest = await kit.rest('POST', '/orders/bulk', { ids: [orders[0].codOrderId], status: 'confirmed' });
    const graphql = await kit.gql(
      `mutation ($ids: [String!]!) { bulkSetCodOrderStatus(input: { ids: $ids, status: "confirmed" }) {
        id ok warnings { checkId message lines } } }`,
      { ids: [orders[1].codOrderId] },
    );

    expect(rest.body).toEqual([{ id: orders[0].codOrderId, ok: true, warnings }]);
    expect(graphql.data?.['bulkSetCodOrderStatus']).toEqual([{ id: orders[1].codOrderId, ok: true, warnings }]);
  });

  it("an order is short when a product of its pack is short, and the pack's own line never makes it short", async () => {
    const { pack, red, cap } = await goods.aShirtAndCap(store(), 'Short');
    const codOrderId = await goods.place(store(), [packLine(pack, [red, cap], 2)]);
    const order = { codOrderId, orderId: String((await kit.rowOf(codOrderId))['orderId']) };
    await kit.http().asOwner(a());
    const isListed = async (): Promise<boolean> => {
      const { items } = fieldsOf(await get('/orders?tab=all&stock=short&limit=100')) as { items: { id: string }[] };
      return items.some(({ id }) => id === codOrderId);
    };
    const seen = async () => ({
      ahead: (await lookAhead(order)).body,
      lines: (fieldsOf(await stockOf(order))['lines'] as { variantId: string; isShort: boolean }[]).map(
        ({ variantId, isShort }) => [variantId, isShort],
      ),
      listed: await isListed(),
    });

    const enough = await seen();
    await recount(cap, 1);
    const short = await seen();

    expect(await kit.stockOf(pack)).toEqual({ onHand: 0, allocated: 0 });
    expect(enough.ahead).toEqual({ warnings: [] });
    expect(enough.lines).toHaveLength(2);
    expect(new Map(enough.lines as [string, boolean][])).toEqual(
      new Map([
        [red, false],
        [cap, false],
      ]),
    );
    expect(short.ahead).toEqual({ warnings: [warningOf(expect.stringContaining('Short cap') as string)] });
    expect(new Map(short.lines as [string, boolean][])).toEqual(
      new Map([
        [red, false],
        [cap, true],
      ]),
    );
    expect([enough.listed, short.listed]).toEqual([false, true]);
  });

  it('takes no row lock: it answers while another transaction holds the stock row', async () => {
    const { variantId, orders } = await twoOrdersOfFiveOnAShelfOfFive('Held row');
    await kit.http().asOwner(a());
    const holder = suite.app.get(TransactionalConnection).rawConnection.createQueryRunner();
    await holder.connect();
    await holder.startTransaction();
    try {
      await holder.query('SELECT id FROM stock_level WHERE "productVariantId" = $1 FOR UPDATE', [variantId]);

      const [ahead, lines] = [await lookAhead(orders[0]), await stockOf(orders[0])];

      expect(holder.isTransactionActive).toBe(true);
      expect(ahead.body).toEqual({ warnings: [warningOf('Held row')] });
      expect(lines.body).toEqual({ lines: [{ variantId, isShort: true, available: 0 }] });
    } finally {
      await holder.rollbackTransaction();
      await holder.release();
    }
  });

  it('confirms and says the stock was not checked when the check fails in the database', async () => {
    const { orders } = await twoOrdersOfFiveOnAShelfOfFive('Failing check');
    await kit.http().asOwner(a());
    const reader = suite.app.get(OrderStockReader);
    vi.spyOn(reader, 'of').mockImplementationOnce((scope) =>
      suite.app.get(TransactionalConnection).getRepository(requestContextOf(scope), StockLevel).query('SELECT 1 / 0'),
    );

    const confirmed = await confirm(orders[0]);

    expect([confirmed.status, fieldsOf(confirmed)]).toMatchObject([
      200,
      { status: 'confirmed', warnings: [{ checkId: 'stock', message: 'stock.not-checked', lines: [] }] },
    ]);
    expect(await kit.rowOf(orders[0].codOrderId)).toMatchObject({ status: 'Confirmed' });
  });

  it('says of each counted product whether it is short, and nothing of an uncounted one', async () => {
    const enough = await aTrackedVariant(suite.app, store(), 'Enough', { listPrice: 900, stockOnHand: 9 });
    const uncounted = await aVariant(suite.app, store(), 'Uncounted', 900);
    const [held, free] = [await buyers.place(store(), enough, 2), await buyers.place(store(), uncounted, 2)];
    await kit.http().asOwner(a());

    const answers = [await stockOf(held), await stockOf(free)];

    expect(answers.map(({ body }) => body)).toEqual([
      { lines: [{ variantId: enough, isShort: false, available: 9 }] },
      { lines: [] },
    ]);
  });

  it('warns of nothing and answers no line without orders.stock-warnings.view', async () => {
    const { orders } = await twoOrdersOfFiveOnAShelfOfFive('Unseen');
    await kit.http().asMember(a(), CONFIRMS);

    const [ahead, lines, confirmed] = [await lookAhead(orders[0]), await stockOf(orders[0]), await confirm(orders[0])];

    expect([ahead.status, ahead.body]).toEqual([200, { warnings: [] }]);
    expect(lines.status).toBe(403);
    expect(fieldsOf(confirmed)).toMatchObject({ status: 'confirmed', warnings: [] });
  });

  it('answers yes or no and no number without inventory.stock.view', async () => {
    const { variantId, orders } = await twoOrdersOfFiveOnAShelfOfFive('No figures');
    await kit.http().asMember(a(), [...CONFIRMS, 'orders.stock-warnings.view']);

    const [ahead, lines] = [await lookAhead(orders[0]), await stockOf(orders[0])];

    expect(ahead.body).toEqual({ warnings: [warningOf('No figures')] });
    expect(lines.body).toEqual({ lines: [{ variantId, isShort: true }] });
  });

  it("answers an agent only their assigned orders, and another business's order never", async () => {
    const { orders } = await twoOrdersOfFiveOnAShelfOfFive('Assigned');
    const agentId = await kit.http().asMember(a(), ['orders.view', 'orders.stock-warnings.view']);
    await kit.http().sql('UPDATE cod_order SET "assigneeId" = $1 WHERE id = $2', [agentId, orders[0].codOrderId]);

    const asAgent = [await stockOf(orders[0]), await stockOf(orders[1])];
    await kit.http().asOwner(suite.fixtures.b);
    const asOther = await stockOf(orders[0]);

    expect(asAgent.map(({ status }) => status)).toEqual([200, 404]);
    expect([asOther.status, fieldsOf(asOther)['code']]).toEqual([404, 'order-ops.order-not-found']);
  });
});

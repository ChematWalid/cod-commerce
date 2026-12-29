import { BuyerOrders } from '@cod/plugin-order-intake';
import { type PermissionKey, TRACKING_ROUTES } from '@cod/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fileRowsOf } from '../../../order-ops/tests/integration/order-export-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { labelledItemsOf } from '../../../tracking/tests/integration/label-reads-kit';
import { acceptanceKit } from './acceptance-kit';
import { consumerKit } from './consumer-kit';
import { exchangeKit } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(903);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching), ...acceptanceKit(dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};
const KEYS: readonly PermissionKey[] = [
  ...(['orders.view', 'orders.view-all'] as const),
  ...(['orders.acceptance.record', 'orders.acceptance.correct'] as const),
];

const CASH_HEADER = 'Cash at delivery';
const REFUSED_HEADER = 'Refused products (packs counted by product)';

interface Cash {
  readonly page: unknown;
  readonly list: unknown;
  readonly tracking: unknown;
  readonly customer: unknown;
  readonly exported: unknown;
}

describe('who reads what a buyer kept or paid', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => kit.api().sql('CREATE EXTENSION IF NOT EXISTS pg_trgm'));
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  const rowIn = async (path: string, id: string) => {
    const { items } = fieldsOf(await kit.ask('GET', `${path}?limit=100`, { expected: 200 })) as {
      items: Record<string, unknown>[];
    };
    return items.find((item) => item['id'] === id);
  };
  const customerRowOf = async (codOrderId: string) => {
    const { phoneE164, storeId } = await orders.rowOf(codOrderId);
    const page = await kit.inTransaction((scope) =>
      suite.app.get(BuyerOrders).ordersOf(scope, [String(storeId)], String(phoneE164), { offset: 0, limit: 100 }),
    );
    return page.items.find(({ id }) => id === codOrderId);
  };
  const exportedOf = async (codOrderId: string) => {
    const { storeId } = await orders.rowOf(codOrderId);
    const query = { ids: [codOrderId] };
    const body = { storeId: String(storeId), scope: 'page', format: 'csv', template: 'accounting', query };
    const answer = await kit.ask('POST', '/orders/export', { body, expected: 200 });
    const [header = [], row = []] = await fileRowsOf(suite.app, String(fieldsOf(answer)['downloadUrl']), 'csv');
    return Object.fromEntries(header.map((name, at) => [name, row[at]]));
  };
  const totalsOf = async (codOrderId: string) =>
    (await kit.detailOf(codOrderId))['totals'] as { readonly total: number; readonly collected?: number };
  const cashOf = async (codOrderId: string): Promise<Cash> => ({
    page: (await totalsOf(codOrderId)).collected,
    list: (await rowIn('/orders', codOrderId))?.['collect'],
    tracking: (await rowIn(TRACKING_ROUTES.list, codOrderId))?.['total'],
    customer: (await customerRowOf(codOrderId))?.collected,
    exported: Number((await exportedOf(codOrderId))[CASH_HEADER]),
  });
  const everywhere = (cash: number): Cash => ({
    ...{ page: cash, list: cash, tracking: cash, customer: cash, exported: cash },
  });

  const accepted = async (cash: number) => {
    const order = await kit.aDelivered(3);
    const kept = await kit.keptOf(order.codOrderId, 2);
    const { acceptanceId } = await kit.accepted(order.codOrderId, { kept, cash });
    return { ...order, acceptanceId };
  };
  const cameBack = async () => {
    const order = await kit.confirmed(undefined, 2);
    await kit.hear(await kit.dispatched(order), 'returned');
    await kit.consume(order.codOrderId);
    await kit.api().asOwner(suite.fixtures.a);
    return order;
  };

  it('shows the cash of a partly accepted order, its mark, its pills and the refused unit', async () => {
    const { codOrderId, acceptanceId } = await accepted(2_500);

    const page = await kit.detailOf(codOrderId);

    expect(await cashOf(codOrderId)).toEqual(everywhere(2_500));
    expect(page).toMatchObject({
      acceptance: { acceptanceId, kind: 'partly-accepted', cash: 2_500 },
      pills: { delivery: 'partially_delivered', payment: 'collected' },
      items: [{ quantity: 3, refusedQuantity: 1 }],
      totals: { itemCount: 3 },
    });
    expect(await rowIn('/orders', codOrderId)).toMatchObject({ isPartlyAccepted: true, itemCount: 3 });
    expect(await rowIn(TRACKING_ROUTES.list, codOrderId)).toMatchObject({
      ...{ isPartlyAccepted: true, orderTotal: (await totalsOf(codOrderId)).total },
    });
    expect(await customerRowOf(codOrderId)).toMatchObject({ isPartlyAccepted: true, itemCount: 3 });
    expect(await exportedOf(codOrderId)).toMatchObject({ [REFUSED_HEADER]: '1', Items: '3' });
  });

  it('shows the cash paid on an exchange that came back, and on no other order of it', async () => {
    const original = await kit.aDelivered(1);
    const exchange = await kit.exchange(original.codOrderId);
    await kit.hear(await kit.sent(exchange), 'returned');
    await kit.consume(exchange.codOrderId);
    await kit.api().asOwner(suite.fixtures.a);

    await kit.accepted(exchange.codOrderId, { kept: [], cash: 500 });

    expect(await cashOf(exchange.codOrderId)).toEqual(everywhere(500));
    expect(await kit.detailOf(exchange.codOrderId)).toMatchObject({
      acceptance: { kind: 'paid-on-return', cash: 500 },
      pills: { delivery: 'returned', payment: 'collected' },
      exchange: { money: { state: 'void', collect: 0, owed: 0 } },
    });
    expect(await rowIn('/orders', exchange.codOrderId)).not.toHaveProperty('isPartlyAccepted');
    expect(await totalsOf(original.codOrderId)).not.toHaveProperty('collected');
  });

  it('shows 0 for a parcel that came back or was lost without cash', async () => {
    const back = await cameBack();
    const lost = await kit.confirmed(undefined, 1);
    await kit.markLost(await kit.dispatched(lost));
    await kit.api().asOwner(suite.fixtures.a);

    expect(await cashOf(back.codOrderId)).toEqual(everywhere(0));
    expect(await cashOf(lost.codOrderId)).toEqual(everywhere(0));
    expect(await exportedOf(back.codOrderId)).not.toHaveProperty([REFUSED_HEADER]);
  });

  it('says nothing new of an order paid in full', async () => {
    const { codOrderId } = await kit.aDelivered(2);

    const page = await kit.detailOf(codOrderId);

    expect(page['acceptance']).toBeNull();
    expect(page['pills']).toEqual({ delivery: 'delivered', payment: 'collected' });
    expect(page['totals']).not.toHaveProperty('collected');
    expect((page['items'] as object[])[0]).not.toHaveProperty('refusedQuantity');
    expect(await rowIn('/orders', codOrderId)).not.toHaveProperty('isPartlyAccepted');
    expect(await rowIn(TRACKING_ROUTES.list, codOrderId)).not.toHaveProperty('isPartlyAccepted');
    expect(await customerRowOf(codOrderId)).not.toHaveProperty('collected');
    const headers = Object.keys(await exportedOf(codOrderId));
    expect(headers).toContain('Items');
    expect(headers.filter((name) => name === CASH_HEADER || name === REFUSED_HEADER)).toEqual([]);
  });

  it('lists the kept units on a label printed again, and offers only those for a return or an exchange', async () => {
    const { codOrderId } = await accepted(2_500);

    const items = await kit.inTransaction((scope) => labelledItemsOf(suite.app, scope, codOrderId));
    const form = fieldsOf(await kit.prefill(codOrderId));
    const itemId = await kit.lineOf(codOrderId);
    const { amounts } = await kit.quotedBody(codOrderId, [{ itemId, quantity: 2 }]);

    expect(items).toMatchObject([{ quantity: 2 }]);
    expect(await kit.leftOf(codOrderId)).toEqual({ status: 'ok', left: [2] });
    expect(form).toMatchObject({ eligible: true, returnable: [{ itemId, quantity: 2 }] });
    expect(amounts.credit).toBe(2_500);
  });

  it('offers to record on the order page and in tracking alike, by where the parcel is', async () => {
    const delivered = await kit.aDelivered(1);
    const back = await cameBack();
    const travelling = await kit.confirmed(undefined, 1);
    await kit.dispatched(travelling);
    await kit.set(travelling.codOrderId, `status = 'Delivered'`);
    const lost = await kit.confirmed(undefined, 1);
    await kit.markLost(await kit.dispatched(lost));
    await kit.api().asOwner(suite.fixtures.a);
    const offeredOn = async ({ codOrderId }: { readonly codOrderId: string }) => {
      const parcel = await kit.ask('GET', TRACKING_ROUTES.parcel.replace(':id', codOrderId), { expected: 200 });
      return [
        ((await kit.detailOf(codOrderId))['allowedActions'] as string[]).includes('record_acceptance'),
        fieldsOf(parcel)['canRecordAcceptance'],
      ];
    };

    expect(await offeredOn(delivered)).toEqual([true, true]);
    expect(await offeredOn(back)).toEqual([true, true]);
    expect(await offeredOn(travelling)).toEqual([false, false]);
    expect(await offeredOn(lost)).toEqual([false, false]);
  });

  it('lists the action the member’s key and the order allow, the same whether a collection holds it (D6606)', async () => {
    const plain = await kit.aDelivered(3);
    const collected = await kit.aDelivered(3);
    const done = await accepted(2_500);
    await kit.inCollection(collected);
    const actionsOf = async (codOrderId: string) =>
      ((await kit.detailOf(codOrderId))['allowedActions'] as string[]).filter((action) => action.includes('accept'));

    await kit.api().asMember(suite.fixtures.a, [...KEYS]);
    const [free, held] = [await kit.detailOf(plain.codOrderId), await kit.detailOf(collected.codOrderId)];

    expect(await actionsOf(plain.codOrderId)).toEqual(['record_acceptance']);
    expect(await actionsOf(done.codOrderId)).toEqual(['correct_acceptance']);
    expect(held['allowedActions']).toEqual(free['allowedActions']);
    expect(Object.keys(held)).toEqual(Object.keys(free));
    expect([held['pills'], held['acceptance']]).toEqual([free['pills'], free['acceptance']]);
    expect(JSON.stringify(held)).not.toMatch(/payout|withdrawn/i);
  });

  it('shows none of it to another business', async () => {
    const { codOrderId } = await accepted(2_500);
    const { phoneE164, storeId } = await orders.rowOf(codOrderId);
    await kit.api().asOwner(suite.fixtures.b);

    const page = await kit.ask('GET', `/orders/${codOrderId}/detail`);

    expect(page.status).toBe(404);
    expect(await rowIn('/orders', codOrderId)).toBeUndefined();
    expect(await rowIn(TRACKING_ROUTES.list, codOrderId)).toBeUndefined();
    const theirs = await kit.inTransaction(
      (scope) =>
        suite.app.get(BuyerOrders).ordersOf(scope, [String(storeId)], String(phoneE164), { offset: 0, limit: 100 }),
      suite.fixtures.b,
    );
    expect(theirs.items).toEqual([]);
  });
});

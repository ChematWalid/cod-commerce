import { BuyerOrders } from '@cod/plugin-order-intake';
import { TRACKING_ROUTES } from '@cod/shared';
import type { StoreFixture } from '@cod/testing';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { aTrackedVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { fixedLinesKit } from '../../../order-ops/tests/integration/fixed-lines-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fileRowsOf } from '../../../order-ops/tests/integration/order-export-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { labelledCollectOf } from '../../../tracking/tests/integration/label-reads-kit';
import { consumerKit } from './consumer-kit';
import { exchangeKit } from './exchange-kit';
import { processKit } from './process-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(992);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};
const { placeFor, discounted } = fixedLinesKit(suite, orders);
const { goodsOf, processReturn } = processKit(dispatching);

let phones = 0;
const aPhone = (): string => `05557700${String((phones += 1)).padStart(2, '0')}`;

/** The user's ruling (D5307, D5319): the credit of the goods given back, and the cash that is left to collect. */
describe('the money of an exchange', { timeout: TEST_TIMEOUT_MS }, () => {
  const store = (): StoreFixture => suite.fixtures.a.stores[0];
  let cheap = '';
  beforeAll(async () => {
    await kit.api().sql('CREATE EXTENSION IF NOT EXISTS pg_trgm');
    cheap = await aTrackedVariant(suite.app, store(), 'Scarf', { listPrice: 2_000, stockOnHand: 50 });
  });
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  /** Three units of 2,500 of a new buyer, delivered, once `change` had its way with the order. */
  const aDeal = async (change: (codOrderId: string) => Promise<unknown> = () => Promise.resolve()) => {
    const placed = { ...(await placeFor(aPhone(), 3)), storeId: store().id };
    await change(placed.codOrderId);
    await kit.confirm(placed);
    return kit.arrived(placed);
  };
  const itemOf = (listed: unknown, id: string) =>
    (listed as { items: Record<string, unknown>[] }).items.find((item) => item['id'] === id);

  it.each(['Shipped', 'Cancelled'])('is void once the carrier loses its parcel, its order %s', async (state) => {
    const original = await kit.aDelivered(1);
    const exchange = await kit.exchange(original.codOrderId);
    const { codOrderId, orderId } = exchange;
    const parcelId = await kit.sent(exchange);
    await kit.set(codOrderId, `status = '${state}'`);
    await kit.api().sql('UPDATE "order" SET state = $2 WHERE id = $1', [orderId, state]);
    await kit.markLost(parcelId);

    await kit.consume(codOrderId);
    await kit.consume(codOrderId);

    expect((await kit.detailOf(codOrderId))['exchange']).toMatchObject({
      money: { state: 'void', collect: 0, owed: 0 },
    });
    expect((await kit.returnsOf(original.codOrderId)).map((found) => found.state)).toEqual(['void']);
    expect(await kit.returnsOf(codOrderId)).toEqual([]);
    expect(await kit.viewOf(original.codOrderId)).toMatchObject({ status: 'ok', items: [{ left: 1, suggested: 0 }] });
  });

  it('credits what the buyer paid for the goods, never the delivery, and owes what the new order leaves', async () => {
    // Arrange: 7,500 of goods given back for one scarf of 2,000
    const { codOrderId } = await aDeal();
    const itemId = await kit.lineOf(codOrderId);

    // Act
    const { amounts } = await kit.quotedBody(
      codOrderId,
      [{ itemId, quantity: 3 }],
      [{ variantId: cheap, quantity: 1 }],
    );

    // Assert
    const delivery = amounts.total - 2_000;
    expect(delivery).toBeGreaterThan(0);
    expect(amounts).toMatchObject({ credit: 7_500, collect: 0, owed: 7_500 - 2_000 - delivery });
  });

  it('shares a manual discount by price, rounds down once, and ignores a typed delivery price', async () => {
    // Arrange: 200 off 7,500 of goods, and a delivery typed at 900
    const { codOrderId } = await aDeal(async (id) => {
      const lines = [{ variantId: kit.variantId(), quantity: 3 }];
      const typed = { shippingPrice: 900, shippingPriceSource: 'manual' };
      const { answer } = await orders.editAtPreview(id, await orders.bodyOf(id, lines, typed));
      expect(answer.status).toBe(200);
      await discounted({ codOrderId: id, orderId: '' });
    });
    const itemId = await kit.lineOf(codOrderId);
    const creditOf = async (quantity: number) =>
      (await kit.quotedBody(codOrderId, [{ itemId, quantity }])).amounts.credit;

    // Act
    const credits = [await creditOf(1), await creditOf(2), await creditOf(3)];

    // Assert
    expect(await kit.orderRowOf({ codOrderId, orderId: '', storeId: '' })).toMatchObject({
      ...{ discountTotal: 200, total: 7_500 - 200 + 900 },
    });
    expect(credits).toEqual([2_433, 4_866, 7_300]);
  });

  it('credits a gift for nothing', async () => {
    // Arrange
    let gift = '';
    const { codOrderId } = await aDeal(async (id) => {
      gift = await kit.addGift(id, 1);
    });

    // Act
    const { amounts } = await kit.quotedBody(codOrderId, [{ itemId: gift, quantity: 1 }]);

    // Assert
    expect(amounts).toMatchObject({ credit: 0, collect: amounts.total, owed: 0 });
  });

  it('collects only the difference wherever cash is read, and keeps the total the value of the order', async () => {
    // Arrange: one unit of 2,500 back for one of 2,500, so the delivery alone is collected
    const { codOrderId } = await aDeal();
    const exchange = await kit.exchange(codOrderId, [{ itemId: await kit.lineOf(codOrderId), quantity: 1 }]);
    const { total, collect } = exchange.amounts;
    const ordinary = await kit.confirmed();
    const created = fakes.finds.creates.length;

    // Act
    await kit.sent(exchange);
    const [parcel] = fakes.finds.creates.slice(created);
    const label = await kit.inTransaction((scope) => labelledCollectOf(suite.app, scope, exchange.codOrderId));
    const list = fieldsOf(await kit.ask('GET', '/orders?limit=100', { expected: 200 }));
    const tracked = fieldsOf(await kit.ask('GET', `${TRACKING_ROUTES.list}?limit=100`, { expected: 200 }));
    const page = await kit.detailOf(exchange.codOrderId);

    // Assert
    expect(collect).toBe(total - 2_500);
    expect(collect).toBeGreaterThan(0);
    expect(parcel).toMatchObject({ collect });
    expect(label).toBe(collect);
    expect(itemOf(list, exchange.codOrderId)).toMatchObject({ total, collect, exchangeState: 'pending' });
    const plain = itemOf(list, ordinary.codOrderId);
    expect(plain).toMatchObject({ collect: plain?.['total'], exchangeState: null });
    expect(itemOf(tracked, exchange.codOrderId)).toMatchObject({ total: collect });
    expect(page).toMatchObject({
      totals: { total, discountTotal: 0 },
      exchange: { ofOrderId: codOrderId, money: { credit: 2_500, state: 'pending', collect, owed: 0 } },
    });
  });

  it('writes both amounts in the exports of an exchange', async () => {
    // Arrange
    const { codOrderId } = await aDeal();
    const exchange = await kit.exchange(codOrderId, [{ itemId: await kit.lineOf(codOrderId), quantity: 1 }]);
    await kit.sent(exchange);
    const { total, collect } = exchange.amounts;
    const page = { storeId: store().id, scope: 'page', format: 'csv', query: { ids: [exchange.codOrderId] } };
    const amountsIn = async (path: string, template: string) => {
      const answer = await kit.ask('POST', path, { body: { ...page, template }, expected: 200 });
      const [header = [], row = []] = await fileRowsOf(suite.app, String(fieldsOf(answer)['downloadUrl']), 'csv');
      return [row[header.indexOf('Total')], row[header.indexOf('Cash at delivery')]];
    };

    // Act
    const written = [
      await amountsIn('/orders/export', 'delivery-sheet'),
      await amountsIn('/orders/export', 'accounting'),
      await amountsIn(TRACKING_ROUTES.export, 'deliveries'),
      await amountsIn(TRACKING_ROUTES.export, 'cash-reconciliation'),
    ];

    // Assert
    expect(written).toEqual(Array.from({ length: 4 }, () => [String(total), String(collect)]));
  });

  it('follows every edit of the new order: its items, its delivery and its discounts (case 3b at exactly 0)', async () => {
    // Arrange: 2,500 of credit
    const { codOrderId } = await aDeal();
    const exchange = await kit.exchange(codOrderId, [{ itemId: await kit.lineOf(codOrderId), quantity: 1 }]);
    const id = exchange.codOrderId;
    const moneyOf = async () => {
      const { totals, exchange: link } = (await kit.detailOf(id)) as {
        totals: { total: number };
        exchange: { money: { credit: number; collect: number; owed: number } };
      };
      const { credit, collect, owed } = link.money;
      const { total } = totals;
      expect([credit, collect, owed]).toEqual([2_500, Math.max(0, total - 2_500), Math.max(0, 2_500 - total)]);
      return totals.total;
    };
    const edit = async (quantity: number, extra: object = {}) => {
      const body = await orders.bodyOf(id, [{ variantId: kit.variantId(), quantity }], { ...extra });
      expect((await orders.editAtPreview(id, body)).answer.status).toBe(200);
      return moneyOf();
    };

    // Act
    const twoUnits = await edit(2);
    const freeDelivery = await edit(1, { shippingPrice: 0, shippingPriceSource: 'manual' });
    await discounted({ codOrderId: id, orderId: exchange.orderId });
    const withDiscount = await moneyOf();

    // Assert
    expect(twoUnits).toBe(exchange.amounts.total + 2_500);
    expect([freeDelivery, withDiscount]).toEqual([2_500, 2_300]);
  });

  it('calls the cash of an exchange cancelled by hand and then delivered collected, in the list too', async () => {
    // Arrange: case 12, whose status says Cancelled while the money was collected
    const { codOrderId } = await aDeal();
    const exchange = await kit.exchange(codOrderId, [{ itemId: await kit.lineOf(codOrderId), quantity: 1 }]);
    await kit.set(exchange.codOrderId, `status = 'Cancelled', "deliveredAt" = now()`);

    // Act
    const list = fieldsOf(await kit.ask('GET', '/orders?limit=100', { expected: 200 }));

    // Assert
    expect(itemOf(list, exchange.codOrderId)).toMatchObject({ status: 'Cancelled', exchangeState: 'due' });
  });

  it("counts in the buyer's spending what was collected, once it was delivered (case 3a)", async () => {
    // Arrange
    const deal = await aDeal();
    const { codOrderId } = deal;
    const phone = String((await kit.orderRowOf(deal))['phoneE164']);
    const spent = () =>
      kit.inTransaction(async (scope) => (await suite.app.get(BuyerOrders).statsOf(scope, phone))?.spent);
    const first = await spent();
    const exchange = await kit.exchange(codOrderId, [{ itemId: await kit.lineOf(codOrderId), quantity: 1 }]);

    // Act
    const parcelId = await kit.sent(exchange);
    const onItsWay = await spent();
    await kit.hear(parcelId, 'delivered');
    const delivered = await spent();

    // Assert
    expect(first).toBe(Number((await kit.orderRowOf(deal))['total']));
    expect(onItsWay).toBe(first);
    expect(delivered).toBe((first ?? 0) + exchange.amounts.collect);
  });

  it('credits exactly what the goods cost, with a return before, over an exchange that was refused and the one after it', async () => {
    // Arrange
    const { codOrderId } = await aDeal((id) => discounted({ codOrderId: id, orderId: '' }));
    const itemId = await kit.lineOf(codOrderId);
    const returned = await processReturn(await kit.opened(codOrderId, { itemId, quantity: 1 }), {
      products: [{ ...(await goodsOf(codOrderId)), totalQuantity: 1, damageQuantity: 0 }],
    });
    const refused = await kit.exchange(codOrderId, [{ itemId, quantity: 2 }]);
    await kit.hear(await kit.sent(refused), 'returned');
    await kit.consume(refused.codOrderId);

    // Act
    const second = await kit.exchange(codOrderId, [{ itemId, quantity: 2 }]);
    await kit.hear(await kit.sent(second), 'delivered');
    await kit.consume(second.codOrderId);

    // Assert
    expect(returned.status).toBe(200);
    expect([refused.amounts.credit, second.amounts.credit]).toEqual([4_867, 4_867]);
    const live = (await kit.returnsOf(codOrderId)).filter(({ state }) => state !== 'void');
    expect(live.map(({ units }) => units)).toEqual([{ [itemId]: 1 }, { [itemId]: 2 }]);
    expect((await kit.prefill(codOrderId)).body).toEqual({ eligible: false, reason: 'already-exchanged' });
  });

  it('settles nothing for an ordinary order refused at the door', async () => {
    // Arrange
    const placed = { ...(await placeFor(aPhone(), 1)), storeId: store().id };
    const { codOrderId } = placed;
    await kit.confirm(placed);
    const parcelId = await kit.dispatched(placed);

    // Act
    await kit.hear(parcelId, 'returned');
    await kit.consume(codOrderId);

    // Assert
    const { phoneE164 } = await kit.orderRowOf(placed);
    const stats = await kit.inTransaction((scope) => suite.app.get(BuyerOrders).statsOf(scope, String(phoneE164)));
    expect(stats?.spent).toBe(0);
    expect(await kit.returnsOf(codOrderId)).toMatchObject([{ kind: 'undelivered', state: 'open' }]);
    expect(await kit.detailOf(codOrderId)).not.toHaveProperty('exchange');
  });
});

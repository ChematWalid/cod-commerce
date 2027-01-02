import { BuyerOrders } from '@cod/plugin-order-intake';
import { beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { aTrackedVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { fixedLinesKit } from '../../../order-ops/tests/integration/fixed-lines-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { fieldsOf } from '../../../order-ops/tests/integration/settings-api-kit';
import { labelledCollectOf } from '../../../tracking/tests/integration/label-reads-kit';
import { consumerKit } from './consumer-kit';
import { exchangeKit } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(996);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};
const { placeFor } = fixedLinesKit(suite, orders);

interface OrderMoney {
  readonly totals: { readonly total: number; readonly shipping: number };
  readonly exchange?: { readonly money: { readonly state: string; readonly collect: number; readonly owed: number } };
}

/** The cash a courier takes for an exchange, up to the end of the chain. */
describe('the cash of exchanges', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeEach(() => kit.api().asOwner(suite.fixtures.a));

  /** `quantity` units of 2,500 the buyer `phone` paid for and has. */
  const aDeal = async (phone: string, quantity: number) => {
    const placed = { ...(await placeFor(phone, quantity)), storeId: suite.fixtures.a.stores[0].id };
    await kit.confirm(placed);
    return kit.arrived(placed);
  };
  const moneyOf = async ({ codOrderId }: ConfirmedOrder) => (await kit.detailOf(codOrderId)) as unknown as OrderMoney;
  const spentOn = async (order: ConfirmedOrder): Promise<number> => {
    const phone = String((await kit.orderRowOf(order))['phoneE164']);
    return (await kit.inTransaction((scope) => suite.app.get(BuyerOrders).statsOf(scope, phone)))?.spent ?? Number.NaN;
  };
  /** Everything the order has left, exchanged for `quantity` units and brought to the buyer. */
  const exchangedFor = async ({ codOrderId }: ConfirmedOrder, quantity: number) => {
    const lines = [{ variantId: kit.variantId(), quantity }];
    const exchange = await kit.exchange(codOrderId, [await kit.firstLineOf(codOrderId)], lines);
    await kit.hear(await kit.sent(exchange), 'delivered');
    await kit.consume(exchange.codOrderId);
    return exchange;
  };

  it('asks the courier for nothing, in the parcel and on its label, when the credit covers the order', async () => {
    // Arrange: 7,500 of goods back for one of 2,500
    const { codOrderId } = await aDeal('0555779801', 3);
    const exchange = await kit.exchange(codOrderId);

    // Act
    await kit.sent(exchange);
    const label = await kit.inTransaction((scope) => labelledCollectOf(suite.app, scope, exchange.codOrderId));

    // Assert
    expect(exchange.amounts.owed).toBeGreaterThan(0);
    expect(fakes.finds.creates.at(-1)).toMatchObject({ collect: 0 });
    expect(label).toBe(0);
  });

  it('follows the order when a product no longer sold is taken out of it', async () => {
    const store = suite.fixtures.a.stores[0];
    const hat = await aTrackedVariant(suite.app, store, 'Hat', { listPrice: 1_500, stockOnHand: 10 });
    const deal = await aDeal('0555779809', 1);
    const stays = { variantId: kit.variantId(), quantity: 1 };
    const returned = [await kit.firstLineOf(deal.codOrderId)];
    const exchange = await kit.exchange(deal.codOrderId, returned, [stays, { variantId: hat, quantity: 1 }]);
    const { shipping } = (await moneyOf(exchange)).totals;
    await kit
      .api()
      .sql('UPDATE product SET enabled = false WHERE id = (SELECT "productId" FROM product_variant WHERE id = $1)', [
        hat,
      ]);

    const { answer } = await orders.editAtPreview(
      exchange.codOrderId,
      await orders.bodyOf(exchange.codOrderId, [stays]),
    );

    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    expect(exchange.amounts).toMatchObject({ total: 4_000 + shipping, credit: 2_500, collect: 1_500 + shipping });
    expect(await moneyOf(exchange)).toMatchObject({
      totals: { total: 2_500 + shipping },
      exchange: { money: { credit: 2_500, collect: shipping, owed: 0 } },
    });
  });

  it('keeps its delivery price once the wilaya is switched off, and no new one is made there', async () => {
    const deals = [await aDeal('0555779810', 1), await aDeal('0555779811', 1)];
    const [deal, later] = deals.map(({ codOrderId }) => codOrderId) as [string, string];
    const exchange = await kit.exchange(deal);
    const { shipping } = (await moneyOf(exchange)).totals;
    const serves = (isServed: boolean) =>
      kit
        .api()
        .sql('UPDATE delivery_fee_rate SET "deliveryEnabled" = $1 WHERE "storeId" = $2', [
          isServed,
          suite.fixtures.a.stores[0].id,
        ]);
    const { body } = await kit.quotedBody(later, [await kit.firstLineOf(later)]);

    await serves(false);
    const two = [{ variantId: kit.variantId(), quantity: 2 }];
    const { answer } = await orders.editAtPreview(exchange.codOrderId, await orders.bodyOf(exchange.codOrderId, two));
    const refused = await kit.place(later, body);
    await serves(true);

    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    expect(await moneyOf(exchange)).toMatchObject({
      totals: { total: 5_000 + shipping, shipping },
      exchange: { money: { credit: 2_500, collect: 2_500 + shipping, owed: 0 } },
    });
    expect(shipping).toBeGreaterThan(0);
    expect([refused.status, fieldsOf(refused)['code']]).toEqual([422, 'order-ops.delivery-unavailable']);
  });

  it('is settled by the goods alone when it is delivered at exactly their price (case 3b)', async () => {
    // Arrange: 2,500 of credit, and a new order of 2,500 whose delivery is free
    const deal = await aDeal('0555779802', 1);
    const exchange = await kit.exchange(deal.codOrderId);
    const free = { shippingPrice: 0, shippingPriceSource: 'manual' };
    const lines = [{ variantId: kit.variantId(), quantity: 1 }];
    const { answer } = await orders.editAtPreview(
      exchange.codOrderId,
      await orders.bodyOf(exchange.codOrderId, lines, free),
    );
    const before = await spentOn(deal);

    // Act
    await kit.hear(await kit.sent(exchange), 'delivered');
    await kit.consume(exchange.codOrderId);

    // Assert
    expect(answer.status).toBe(200);
    expect(await moneyOf(exchange)).toMatchObject({
      totals: { total: 2_500 },
      exchange: { money: { credit: 2_500, state: 'due', collect: 0, owed: 0 } },
    });
    expect(await spentOn(deal)).toBe(before);
    expect(await kit.returnsOf(deal.codOrderId)).toMatchObject([{ kind: 'exchange', state: 'open' }]);
  });

  it('leaves the buyer out of pocket for the goods they kept and every delivery, whatever the chain', async () => {
    // Arrange: 7,500 of goods, exchanged for 2,500, exchanged for 5,000
    const first = await aDeal('0555779803', 3);

    // Act
    const second = await exchangedFor(first, 1);
    const third = await exchangedFor(second, 2);

    // Assert
    const [paid, ...exchanges] = [await moneyOf(first), await moneyOf(second), await moneyOf(third)];
    const settled = exchanges.map(({ exchange }) => exchange?.money);
    const collected = settled.reduce((sum, money) => sum + (money?.collect ?? 0), paid.totals.total);
    const owed = settled.reduce((sum, money) => sum + (money?.owed ?? 0), 0);
    const deliveries = [paid, ...exchanges].reduce((sum, { totals }) => sum + totals.shipping, 0);
    expect(settled.map((money) => money?.state)).toEqual(['due', 'due']);
    expect([settled[0]?.collect, settled[1]?.owed]).toEqual([0, 0]);
    expect(collected - owed).toBe(5_000 + deliveries);
    expect(await spentOn(first)).toBe(collected);
  });

  it('counts the cash of one the carrier delivered after staff marked it returned (case 12)', async () => {
    // Arrange
    const deal = await aDeal('0555779804', 1);
    const exchange = await kit.exchange(deal.codOrderId);
    const parcelId = await kit.sent(exchange);
    await kit.moveOrder(exchange, 'Returned');
    const before = await spentOn(deal);

    // Act
    await kit.hear(parcelId, 'delivered');

    // Assert
    expect(before).toBe((await moneyOf(deal)).totals.total);
    expect(await kit.orderRowOf(exchange)).toMatchObject({ status: 'Returned' });
    expect(exchange.amounts.collect).toBeGreaterThan(0);
    expect(await spentOn(deal)).toBe(before + exchange.amounts.collect);
  });
});

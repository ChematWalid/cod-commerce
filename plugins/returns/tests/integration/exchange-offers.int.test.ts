import { asOperationContext as asOffersContext, OfferAdminService, OfferCodesService } from '@cod/plugin-offers';
import { type OfferInput, toBusinessId, toStoreId } from '@cod/shared';
import { randomUUID } from 'node:crypto';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { accepted, aQuotedDraft, submit } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aTrackedVariant, storeContext } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import type { ChosenUnits } from '../../domain/units';
import { consumerKit } from './consumer-kit';
import { exchangeKit, type NewLines } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(995);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...consumerKit(suite, dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};

const CODE = 'MINUS500';
const held = {} as { shirt: string; hat: string; scarf: string; mug: string; lineOffer: string };

/** Offers as a store runs them, on orders a buyer really placed: no price of these tests is written by SQL. */
describe('exchanging goods bought on offers', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];

  /** A published offer of the store, with its code when it has one; its id. */
  const anOffer = async (input: OfferInput, code?: string): Promise<string> => {
    const scope = { businessId: toBusinessId(a().businessId), storeId: toStoreId(store().id) };
    const ctx = asOffersContext(await storeContext(suite.app, store(), 'admin'));
    const offers = suite.app.get(OfferAdminService);
    const { id } = await offers.createDraft(ctx, scope, input);
    await offers.publish(ctx, scope, id);
    if (code !== undefined) await suite.app.get(OfferCodesService).add(ctx, scope, id, [{ code, usageLimit: 50 }]);
    return id;
  };

  beforeAll(async () => {
    const variant = (name: string, listPrice: number) =>
      aTrackedVariant(suite.app, store(), name, { listPrice, stockOnHand: 50 });
    held.shirt = await variant('Offer shirt', 2_000);
    held.hat = await variant('Offer hat', 1_000);
    held.scarf = await variant('Offer scarf', 3_000);
    held.mug = await variant('Offer mug', 900);
    held.lineOffer = await anOffer({
      ...{ kind: 'product_discount', title: 'Shirts at 10 % off', totalUsageLimit: 100 },
      config: { valueType: 'percent', value: 10, appliesTo: 'targets' },
      targets: [{ refType: 'variant', refId: held.shirt }],
      combinesWith: { order: true },
    });
    const order = { kind: 'order_discount', method: 'codes', title: '500 off' } as const;
    await anOffer({ ...order, config: { valueType: 'fixed', value: 500 }, combinesWith: { product: true } }, CODE);
    await anOffer({
      ...{ kind: 'bxgy', title: 'Two mugs, one more free' },
      config: { appliesTo: 'targets', buyQuantity: 2, getQuantity: 1, getFrom: 'same', gift: { mode: 'free' } },
      targets: [{ refType: 'variant', refId: held.mug }],
    });
  });
  beforeEach(() => kit.api().asOwner(a()));

  /** An order the buyer `phone` placed on the store's form for `orderItems` with `codes`, brought to them. */
  const bought = async (phone: string, orderItems: NewLines, codes: readonly string[] = []) => {
    const spec = { variantId: held.shirt, phone, extra: { orderItems: [...orderItems], codes: [...codes] } };
    const { draft } = await aQuotedDraft(suite.app, a(), store(), spec);
    const codOrderId = accepted(await submit(suite.app, store().id, draft)).id;
    const placed = { codOrderId, orderId: String((await orders.rowOf(codOrderId))['orderId']), storeId: store().id };
    await kit.confirm(placed);
    return kit.arrived(placed);
  };
  /** Two shirts at 1,800, a hat at 1,000 and a scarf at 3,000, less 500 by code: 7,100 paid for 7,600 of goods. */
  const aBasket = (phone: string) => {
    const one = [held.hat, held.scarf].map((variantId) => ({ variantId, quantity: 1 }));
    return bought(phone, [{ variantId: held.shirt, quantity: 2 }, ...one], [CODE]);
  };
  /** The order's lines as the placement stored them. */
  const storedLinesOf = (codOrderId: string) =>
    kit
      .api()
      .sql<{ id: string; variantId: string; kind: string; quantity: number; unitPrice: number; totalPrice: number }>(
        `SELECT id, "variantId"::text AS "variantId", kind, quantity, "unitPrice", "totalPrice"
       FROM cod_order_item WHERE "codOrderId" = $1`,
        [codOrderId],
      );
  /** The order's line of `variantId` that is, or is not, a gift. */
  const lineFor = async (codOrderId: string, variantId: string, isGift = false): Promise<string> => {
    const lines = await storedLinesOf(codOrderId);
    return lines.find((line) => line.variantId === variantId && (line.kind === 'gift') === isGift)?.id ?? '';
  };
  const creditOf = async (codOrderId: string, ...returned: ChosenUnits[]) =>
    (await kit.quotedBody(codOrderId, returned)).amounts.credit;
  /** What the buyer paid for the goods of an order, its delivery aside. */
  const goodsPaidOf = async (codOrderId: string): Promise<number> => {
    const { totals } = (await kit.detailOf(codOrderId)) as { totals: { total: number; shipping: number } };
    return totals.total - totals.shipping;
  };

  it("credits a unit at its line offer's price, and every unit with the goods paid", async () => {
    // Arrange: 2,000 less 10 %
    const { codOrderId } = await bought('0555779911', [{ variantId: held.shirt, quantity: 2 }]);
    const itemId = await lineFor(codOrderId, held.shirt);

    // Act
    const credits = [
      await creditOf(codOrderId, { itemId, quantity: 1 }),
      await creditOf(codOrderId, { itemId, quantity: 2 }),
    ];

    // Assert
    expect(await storedLinesOf(codOrderId)).toMatchObject([{ quantity: 2, unitPrice: 1_800, totalPrice: 3_600 }]);
    expect(credits).toEqual([1_800, 3_600]);
    expect(await goodsPaidOf(codOrderId)).toBe(3_600);
  });

  it('credits the gift of an offer for nothing, and what was bought with it at its full price', async () => {
    // Arrange: three mugs of 900 in the cart, one of them free
    const mugs = await bought('0555779912', [{ variantId: held.mug, quantity: 3 }]);
    const { codOrderId } = mugs;
    const paid = await lineFor(codOrderId, held.mug);
    const gift = await lineFor(codOrderId, held.mug, true);

    // Act
    const credits = [
      await creditOf(codOrderId, { itemId: paid, quantity: 1 }),
      await creditOf(codOrderId, { itemId: gift, quantity: 1 }),
      await creditOf(codOrderId, { itemId: paid, quantity: 2 }, { itemId: gift, quantity: 1 }),
    ];

    // Assert: the gift's saving is in its own price, never in the order's discounts too
    const lines = Object.fromEntries((await storedLinesOf(codOrderId)).map(({ kind, ...line }) => [kind, line]));
    expect(lines).toMatchObject({
      cart: { id: paid, quantity: 2, unitPrice: 900, totalPrice: 1_800 },
      gift: { id: gift, quantity: 1, unitPrice: 0, totalPrice: 0 },
    });
    expect(await kit.orderRowOf(mugs)).toMatchObject({ discountTotal: 0 });
    expect(credits).toEqual([900, 0, 1_800]);
    expect(await goodsPaidOf(codOrderId)).toBe(1_800);
  });

  it('credits each product with its share of what was paid, and all of them with all of it', async () => {
    // Arrange
    const basket = await aBasket('0555779901');
    const { codOrderId } = basket;
    const [shirt, hat, scarf] = [
      await lineFor(codOrderId, held.shirt),
      await lineFor(codOrderId, held.hat),
      await lineFor(codOrderId, held.scarf),
    ];

    // Act
    const credits = [
      await creditOf(codOrderId, { itemId: shirt, quantity: 1 }),
      await creditOf(codOrderId, { itemId: hat, quantity: 1 }),
      await creditOf(codOrderId, { itemId: scarf, quantity: 1 }),
    ];
    const everything = await creditOf(
      codOrderId,
      { itemId: shirt, quantity: 2 },
      { itemId: hat, quantity: 1 },
      { itemId: scarf, quantity: 1 },
    );

    // Assert: 7,100 / 7,600 of 1,800, of 1,000 and of 3,000, rounded down
    expect(credits).toEqual([1_681, 934, 2_802]);
    expect(everything).toBe(7_100);
    expect(await kit.orderRowOf(basket)).toMatchObject({ discountTotal: 500 });
    expect(await goodsPaidOf(codOrderId)).toBe(7_100);
  });

  it('takes one product of three back, and leaves the others to a return', async () => {
    // Arrange
    const { codOrderId } = await aBasket('0555779902');
    const hat = await lineFor(codOrderId, held.hat);

    // Act
    const exchange = await kit.exchange(
      codOrderId,
      [{ itemId: hat, quantity: 1 }],
      [{ variantId: held.scarf, quantity: 1 }],
    );
    await kit.hear(await kit.sent(exchange), 'delivered');
    await kit.consume(exchange.codOrderId);
    const [own] = await kit.returnsOf(codOrderId);
    await kit.process(own?.id ?? '');
    const { items } = await kit.viewOf(codOrderId);

    // Assert
    expect(exchange.amounts.credit).toBe(934);
    expect(own).toMatchObject({ kind: 'exchange', state: 'open', units: { [hat]: 1 } });
    expect(Object.fromEntries(items.map(({ variantId, left }) => [variantId, left]))).toEqual({
      [held.shirt]: 2,
      [held.hat]: 0,
      [held.scarf]: 1,
    });
  });

  it("counts the new order's offers as a plain order does, and gives them back when it is cancelled", async () => {
    // Arrange
    const { codOrderId } = await aBasket('0555779903');
    const usesOf = async () => {
      const [offer] = await kit
        .api()
        .sql<{ uses: number }>('SELECT "usageCount" AS uses FROM offers_offer WHERE id = $1', [held.lineOffer]);
      return Number(offer?.uses);
    };
    const lines = [{ variantId: held.shirt, quantity: 1 }];
    const returned = [{ itemId: await lineFor(codOrderId, held.hat), quantity: 1 }];
    const { orderClient, orderItems } = await kit.draftOf(codOrderId, returned, lines);
    const uses = [await usesOf()];

    // Act
    const copy = { body: { orderClient, orderItems }, key: randomUUID(), expected: 201 };
    await kit.ask('POST', `/orders/${codOrderId}/duplicate`, copy);
    uses.push(await usesOf());
    const exchange = await kit.exchange(codOrderId, returned, lines);
    uses.push(await usesOf());
    await kit.cancelAsStaff(exchange);
    uses.push(await usesOf());

    // Assert
    const [before = 0] = uses;
    expect(uses).toEqual([before, before + 1, before + 2, before + 1]);
  });
});

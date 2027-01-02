import type { OfferInput, OfferPerformance } from '@cod/shared';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { accepted, aQuotedDraft, submit } from '../../../order-intake/tests/integration/order-intake-http-kit';
import { aTrackedVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { aPublishedOffer } from '../../../order-ops/tests/integration/store-offers-kit';
import { acceptanceKit } from './acceptance-kit';
import { exchangeKit, type NewLines } from './exchange-kit';
import { returnsKit, returnsSuite } from './returns-kit';

const suite = returnsSuite(859);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const returns = returnsKit(suite, dispatching);
const kit = {
  ...{ ...dispatching, ...returns, ...acceptanceKit(dispatching) },
  ...exchangeKit(suite, orders, dispatching, returns),
};

const [MINUS_500, FREE_DELIVERY] = ['MINUS500', 'FREESHIP'];
const SHIRT_DISCOUNT = 200;
const COMBINES = { product: true, order: true, delivery: true };
type Figures = Record<'line' | 'order' | 'delivery', OfferPerformance>;
const held = {} as { shirt: string; hat: string; offers: Record<keyof Figures, string> };

describe('the figures of an offer, from orders buyers really placed', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const store = () => a().stores[0];
  const anOffer = (input: OfferInput, code?: string) =>
    aPublishedOffer(suite.app, a(), { ...input, combinesWith: COMBINES }, code);

  beforeAll(async () => {
    const variant = (name: string, listPrice: number) =>
      aTrackedVariant(suite.app, store(), name, { listPrice, stockOnHand: 50 });
    held.shirt = await variant('Figures shirt', 2_000);
    held.hat = await variant('Figures hat', 1_000);
    const line = await anOffer({
      ...{ kind: 'product_discount', title: 'Shirts at 10 % off' },
      config: { valueType: 'percent', value: 10, appliesTo: 'targets' },
      targets: [{ refType: 'variant', refId: held.shirt }],
    });
    const byCode = { method: 'codes' } as const;
    const fixed = { valueType: 'fixed', value: 500 };
    const order = await anOffer({ ...byCode, kind: 'order_discount', title: '500 off', config: fixed }, MINUS_500);
    const delivery = await anOffer({ ...byCode, kind: 'free_delivery', title: 'Free', config: {} }, FREE_DELIVERY);
    held.offers = { line, order, delivery };
  });
  beforeEach(() => kit.api().asOwner(a()));

  const statsOf = async (offerId: string): Promise<OfferPerformance> =>
    (await kit.ask('GET', `/offers/${offerId}/stats`, { expected: 200 })).body as OfferPerformance;
  const figures = async (): Promise<Figures> => ({
    line: await statsOf(held.offers.line),
    order: await statsOf(held.offers.order),
    delivery: await statsOf(held.offers.delivery),
  });
  const addedBy = async (change: () => Promise<unknown>): Promise<Figures> => {
    const before = await figures();
    await change();
    const after = await figures();
    const added = (offer: keyof Figures): OfferPerformance => ({
      orders: after[offer].orders - before[offer].orders,
      deliveredRevenue: after[offer].deliveredRevenue - before[offer].deliveredRevenue,
      discountGiven: after[offer].discountGiven - before[offer].discountGiven,
    });
    return { line: added('line'), order: added('order'), delivery: added('delivery') };
  };
  const figure = (orderCount: number, deliveredRevenue: number, discountGiven: number): OfferPerformance => ({
    orders: orderCount,
    ...{ deliveredRevenue, discountGiven },
  });
  const UNCHANGED = figure(0, 0, 0);

  const placed = async (phone: string, orderItems: NewLines, codes: readonly string[] = []) => {
    const spec = { variantId: held.shirt, phone, extra: { orderItems: [...orderItems], codes: [...codes] } };
    const { draft, quote } = await aQuotedDraft(suite.app, a(), store(), spec);
    const codOrderId = accepted(await submit(suite.app, store().id, draft)).id;
    const orderId = String((await orders.rowOf(codOrderId))['orderId']);
    return { codOrderId, orderId, storeId: store().id, total: quote.total, deliveryFee: quote.delivery.fee };
  };
  const bought = async (phone: string, orderItems: NewLines) => {
    const order = await placed(phone, orderItems);
    await kit.confirm(order);
    return kit.arrived(order);
  };
  const shirts = (quantity: number) => ({ variantId: held.shirt, quantity });

  it('follow an order from its placing through an edit to its delivery, each offer with its own discount', async () => {
    let order = {} as Awaited<ReturnType<typeof placed>>;
    const onPlacing = await addedBy(async () => {
      order = await placed('0555858901', [shirts(1)], [MINUS_500, FREE_DELIVERY]);
    });
    const onEdit = await addedBy(async () => {
      const { answer } = await orders.editAtPreview(
        order.codOrderId,
        await orders.bodyOf(order.codOrderId, [shirts(2)]),
      );
      expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    });
    const onDelivery = await addedBy(async () => {
      await kit.confirm(order);
      await kit.arrived(order);
    });

    expect(order.deliveryFee).toBeGreaterThan(0);
    expect(onPlacing).toEqual({
      line: figure(1, 0, SHIRT_DISCOUNT),
      order: figure(1, 0, 500),
      delivery: figure(1, 0, order.deliveryFee),
    });
    expect(onEdit).toEqual({ line: figure(0, 0, SHIRT_DISCOUNT), order: UNCHANGED, delivery: UNCHANGED });
    const cash = figure(0, 2 * 1_800 - 500, 0);
    expect(onDelivery).toEqual({ line: cash, order: cash, delivery: cash });
  });

  it('forget an order that is cancelled', async () => {
    const added = await addedBy(async () => {
      await kit.cancelAsStaff(await placed('0555858902', [shirts(1)], [MINUS_500]));
    });

    expect(added).toEqual({ line: UNCHANGED, order: UNCHANGED, delivery: UNCHANGED });
  });

  it('take from an exchange only the cash its credit left to pay', async () => {
    const hat = await bought('0555858903', [{ variantId: held.hat, quantity: 1 }]);
    let collect = 0;
    const added = await addedBy(async () => {
      const exchange = await kit.exchange(hat.codOrderId, undefined, [shirts(1)]);
      ({ collect } = exchange.amounts);
      expect(exchange.amounts.credit).toBe(1_000);
      await kit.hear(await kit.sent(exchange), 'delivered');
    });

    expect(collect).toBeGreaterThan(0);
    expect(added.line).toEqual(figure(1, collect, SHIRT_DISCOUNT));
  });

  it('take from a partly accepted order only what its buyer paid', async () => {
    const added = await addedBy(async () => {
      const { codOrderId } = await bought('0555858904', [shirts(3)]);
      await kit.accepted(codOrderId, { kept: await kit.keptOf(codOrderId, 1), cash: 1_900 });
    });

    expect(added.line).toEqual(figure(1, 1_900, 3 * SHIRT_DISCOUNT));
  });
});

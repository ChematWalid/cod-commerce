import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { beforeEach, describe, expect, it } from 'vitest';
import { packGoodsKit } from '../../../order-intake/tests/integration/pack-goods-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { CAP_PRICE, DELIVERY, goneProductsKit, ORAN, SHIRT_PRICE } from './gone-products-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(1013, 'test-order-edit-delivery', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const orders = orderEditKit(suite);
const kit = goneProductsKit(suite, orders, packGoodsKit(suite));
const line = (variantId: string, quantity = 1) => ({ variantId, quantity });
const ALGIERS = '16';
const PLACED_TOTAL = SHIRT_PRICE + CAP_PRICE + DELIVERY;
const UNSERVED = [422, C.DELIVERY_UNAVAILABLE];
const UNPRICED = [422, C.EDIT_DELIVERY_UNPRICED];
const FREE = { shippingPrice: 0, shippingPriceSource: 'manual' };

const serves = (isServed: boolean, ...wilayas: string[]) =>
  orders
    .http()
    .sql('UPDATE delivery_fee_rate SET "deliveryEnabled" = $1 WHERE "storeId" = $2 AND "provinceCode" = ANY($3)', [
      isServed,
      kit.store().id,
      wilayas,
    ]);

const anOrder = async (name: string, phone?: string) => {
  const { shirt, cap } = await kit.aShirtAndACap(name);
  return { shirt, cap, order: await kit.place([line(shirt), line(cap)], phone) };
};

describe('editing an order whose delivery has no price today (issue 935)', () => {
  beforeEach(async () => {
    await orders.http().asOwner(suite.fixtures.a);
    await serves(true, ALGIERS, ORAN.wilayaCode);
  });

  it('refuses a wilaya the store does not serve, previewed or saved, and writes nothing', async () => {
    const { shirt, cap, order } = await anOrder('Unserved');
    await serves(false, ORAN.wilayaCode);
    const lines = [line(shirt), line(cap)];

    expect(await kit.previewRefusalOf(order, lines, ORAN)).toEqual(UNSERVED);
    expect(await kit.refusalOf(order, lines, ORAN)).toEqual(UNSERVED);
    await kit.expectOneTotal(order, PLACED_TOTAL);
  });

  it('keeps the price agreed for the same place, with another phone and with one more cap', async () => {
    const { shirt, cap, order } = await anOrder('Switched off');
    await serves(false, ALGIERS);

    const called = await kit.edited(order, [line(shirt), line(cap)], { phone: '+213555998851' });
    const more = await kit.edited(order, [line(shirt), line(cap, 2)]);

    expect(called).toMatchObject({ drift: 0, delta: 0, after: { total: 2_800, shipping: DELIVERY } });
    expect(more).toMatchObject({ delta: CAP_PRICE, after: { total: 3_600, shipping: DELIVERY } });
  });

  it('keeps a delivery staff made free at 0, and has no quote to go back to', async () => {
    const { shirt, cap, order } = await anOrder('Made free');
    const lines = [line(shirt), line(cap)];
    const freed = await orders.editAtPreview(order.codOrderId, await orders.bodyOf(order.codOrderId, lines, FREE));
    await serves(false, ALGIERS);

    const called = await kit.edited(order, lines, { phone: '+213555998852' });
    const back = await orders.preview(
      order.codOrderId,
      await orders.bodyOf(order.codOrderId, lines, { shippingPriceSource: 'quote' }),
    );

    expect(freed.answer.status).toBe(200);
    expect(called.after).toMatchObject({ total: SHIRT_PRICE + CAP_PRICE, shipping: 0 });
    expect([back.status, fieldsOf(back)['code']]).toEqual(UNPRICED);
  });

  it('merges two orders at the delivery price of the one it keeps', async () => {
    const phone = '0555998853';
    const { cap, order } = await anOrder('Merged', phone);
    const newer = await kit.place([line(cap)], phone);
    await serves(false, ALGIERS);

    const answer = await orders.http().rest('POST', `/orders/${newer.codOrderId}/merge`);

    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    await kit.expectOneTotal(order, PLACED_TOTAL + CAP_PRICE);
  });

  it('keeps an offer of free delivery and its use, until a change of the goods ends it', async () => {
    const offerId = await kit.publish({
      kind: 'free_delivery',
      title: 'Free from two',
      config: { threshold: { type: 'pieces', min: 2 } },
      targets: [],
    });
    const { shirt, cap, order } = await anOrder('Offered free');
    await serves(false, ALGIERS);

    const more = await kit.edited(order, [line(shirt), line(cap, 2)]);
    const uses = await kit.usesOf(offerId);
    const ended = await kit.refusalOf(order, [line(shirt)]);
    const typed = { ...(await orders.bodyOf(order.codOrderId, [line(shirt)])), ...FREE, shippingPrice: 400 };
    const { seen, answer } = await orders.editAtPreview(order.codOrderId, typed);

    expect(more.after).toMatchObject({ total: SHIRT_PRICE + 2 * CAP_PRICE, shipping: 0 });
    expect(ended).toEqual(UNPRICED);
    expect([answer.status, seen.after.total]).toEqual([200, SHIRT_PRICE + 400]);
    const usesAfter = await kit.usesOf(offerId);
    await kit.pause(offerId);

    expect([uses, usesAfter]).toEqual([1, 0]);
  });

  describe.each(['disabled', 'deleted'] as const)('with a product that is %s since', (offSale) => {
    const freeFrom2000 = (title: string) =>
      kit.publish({
        ...{ kind: 'free_delivery', title, targets: [] },
        config: { threshold: { type: 'amount', min: 2_000 } },
      });

    it('refuses a change that ends the free delivery, until staff type a price', async () => {
      const offerId = await freeFrom2000(`Free with a ${offSale} shirt`);
      const { shirt, cap, order } = await anOrder(`Free, then ${offSale}`);
      await serves(false, ALGIERS);
      await kit.takeOffSale(shirt, offSale);

      const refused = [
        await kit.previewRefusalOf(order, [line(shirt)]),
        await kit.refusalOf(order, [line(shirt)]),
        await kit.refusalOf(order, [line(cap)]),
      ];
      const typed = { ...(await orders.bodyOf(order.codOrderId, [line(shirt)])), ...FREE, shippingPrice: 400 };
      const { seen, answer } = await orders.editAtPreview(order.codOrderId, typed);
      await kit.pause(offerId);

      expect(refused).toEqual([UNPRICED, UNPRICED, UNPRICED]);
      expect([answer.status, seen.after.total]).toEqual([200, SHIRT_PRICE + 400]);
    });

    it('makes the delivery free once the change reaches the offer', async () => {
      const offerId = await freeFrom2000(`Reached with a ${offSale} shirt`);
      const { shirt, cap } = await kit.aShirtAndACap(`Paid, then ${offSale}`);
      const order = await kit.place([line(shirt)]);
      await serves(false, ALGIERS);
      await kit.takeOffSale(shirt, offSale);

      const reached = await kit.edited(order, [line(shirt), line(cap)]);
      await kit.pause(offerId);

      expect(reached.after).toMatchObject({ total: SHIRT_PRICE + CAP_PRICE, shipping: 0 });
    });
  });
});

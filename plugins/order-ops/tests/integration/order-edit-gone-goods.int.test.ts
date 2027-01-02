import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { beforeEach, describe, expect, it } from 'vitest';
import { PACK_PRICE, packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { CAP_PRICE, DELIVERY, goneProductsKit, type OffSale, SHIRT_PRICE } from './gone-products-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';

const suite = orderActionsSuite(1011, 'test-order-edit-gone-goods', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const orders = orderEditKit(suite);
const goods = packGoodsKit(suite);
const kit = goneProductsKit(suite, orders, goods);
const line = (variantId: string, quantity = 1) => ({ variantId, quantity });
const OFF_SALE: readonly OffSale[] = ['disabled', 'deleted'];
const UNAVAILABLE = [422, C.EDIT_VARIANT_UNAVAILABLE];

describe('editing an order with a pack of a product no longer sold (issue 809)', () => {
  beforeEach(() => orders.http().asOwner(suite.fixtures.a));

  const twoPacks = async (name: string) => {
    const made = await goods.aShirtAndCap(kit.store(), name);
    const { cap: beside } = await kit.aShirtAndACap(`${name} beside`);
    const packs = (quantity: number) => packLine(made.pack, [made.red, made.cap], quantity);
    return { made, beside, packs, order: await kit.place([packs(2), line(beside)]) };
  };
  const TWO_PACKS_TOTAL = 2 * PACK_PRICE + CAP_PRICE + DELIVERY;

  it.each(OFF_SALE)('keeps it with a %s product inside, adds none and takes it out', async (how) => {
    const { made, beside, packs, order } = await twoPacks(`Inside ${how}`);
    await kit.takeOffSale(made.cap, how);

    const kept = await kit.edited(order, [packs(2), line(beside)], { phone: '+213555998821' });
    const refused = await kit.refusalOf(order, [packs(3), line(beside)]);
    const taken = await kit.edited(order, [line(beside)]);

    expect(kept).toMatchObject({ delta: 0, after: { total: TWO_PACKS_TOTAL } });
    expect(refused).toEqual(UNAVAILABLE);
    expect(taken).toMatchObject({ delta: -2 * PACK_PRICE, after: { total: CAP_PRICE + DELIVERY } });
    expect(await kit.allocatedOf(made.red, made.cap, beside)).toEqual([0, 0, 1]);
  });

  it('keeps fewer with a disabled product inside, and not with a deleted one', async () => {
    const disabled = await twoPacks('Fewer disabled');
    const deleted = await twoPacks('Fewer deleted');
    await kit.takeOffSale(disabled.made.cap, 'disabled');
    await kit.takeOffSale(deleted.made.cap, 'deleted');

    const seen = await kit.edited(disabled.order, [disabled.packs(1), line(disabled.beside)]);

    expect(seen.after.total).toBe(TWO_PACKS_TOTAL - PACK_PRICE);
    expect(await kit.allocatedOf(disabled.made.red, disabled.made.cap)).toEqual([1, 1]);
    expect(await kit.refusalOf(deleted.order, [deleted.packs(1), line(deleted.beside)])).toEqual(UNAVAILABLE);
  });

  it.each(OFF_SALE)('keeps a %s pack at the price agreed, and takes it out', async (how) => {
    const { made, beside, packs, order } = await twoPacks(`Pack ${how}`);
    await orders.http().sql('UPDATE product_variant_price SET price = 3000 WHERE "variantId" = $1', [made.pack]);
    await kit.takeOffSale(made.pack, how);

    const kept = await kit.edited(order, [packs(2), line(beside)], { phone: '+213555998822' });
    const taken = await kit.edited(order, [line(beside)]);

    expect(kept).toMatchObject({ before: null, drift: null, delta: 0, after: { total: TWO_PACKS_TOTAL } });
    expect(taken.after.total).toBe(CAP_PRICE + DELIVERY);
  });
});

describe('editing an order with offers on a product no longer sold (issue 809)', () => {
  beforeEach(() => orders.http().asOwner(suite.fixtures.a));

  it.each(OFF_SALE)('keeps a free add-on that is %s', async (how) => {
    const { shirt: scarf, cap } = await kit.aShirtAndACap(`Add-on ${how}`);
    const offerId = await kit.publish({
      kind: 'addon',
      title: `Scarf ${how}`,
      config: {
        condition: 'targets',
        price: { mode: 'fixed', value: 0 },
        maxPiecesPerOrder: 1,
        placement: 'order_form',
      },
      targets: [
        { role: 'buy', refType: 'variant', refId: cap },
        { role: 'addon', refType: 'variant', refId: scarf },
      ],
    });
    const addon = { offerId, parentVariantId: cap };
    const phone = how === 'disabled' ? '+213555998831' : '+213555998832';
    const order = await orders.placeToken(
      kit.store(),
      {
        total: CAP_PRICE + DELIVERY,
        shipping: DELIVERY,
        lines: [{ variantId: cap, quantity: 1, unitPrice: CAP_PRICE, originalPrice: CAP_PRICE, offerIds: [] }],
        addons: [{ variantId: scarf, quantity: 1, unitPrice: 0, offerIds: [offerId], addon }],
        discounts: [],
        applied: [],
        historyPriced: true,
        delivery: 'resolved',
      },
      phone,
    );
    await kit.takeOffSale(scarf, how);

    const seen = await kit.edited(order, [line(cap)], { phone: '+213555998833' });

    expect(seen).toMatchObject({ before: null, delta: 0, after: { total: CAP_PRICE + DELIVERY } });
    expect(await orders.keyedLinesOf(order.orderId)).toMatchObject([
      { variantId: cap, quantity: 1, addon: null },
      { variantId: scarf, quantity: 1, addon: offerId },
    ]);
    expect(await kit.allocatedOf(scarf, cap)).toEqual([1, 1]);
  });

  it('refuses a deleted product whose gift became a bought unit, in the preview as in the save', async () => {
    const { shirt } = await kit.aShirtAndACap('Gift over');
    const offerId = await kit.publish({
      kind: 'bxgy',
      title: 'Two bought, one free',
      config: { appliesTo: 'targets', buyQuantity: 2, getQuantity: 1, getFrom: 'same', gift: { mode: 'free' } },
      targets: [{ refType: 'variant', refId: shirt }],
    });
    const order = await kit.place([line(shirt, 3)]);
    const gifted = (await orders.rowOf(order.codOrderId))['total'];
    await kit.pause(offerId);
    await kit.takeOffSale(shirt, 'deleted');
    const phone = { phone: '+213555998841' };

    expect(gifted).toBe(2 * SHIRT_PRICE + DELIVERY);
    expect(await kit.previewRefusalOf(order, [line(shirt, 3)], phone)).toEqual(UNAVAILABLE);
    expect(await kit.refusalOf(order, [line(shirt, 3)], phone)).toEqual(UNAVAILABLE);
  });

  it('keeps today’s discount on the goods kept, and gives its use back once they fall below its minimum', async () => {
    const offerId = await kit.publish({
      kind: 'order_discount',
      title: '10 % from 2,000',
      config: { valueType: 'percent', value: 10, minimum: { type: 'amount', min: 2_000 } },
      targets: [],
    });
    const { shirt, cap } = await kit.aShirtAndACap('Discounted goods');
    const order = await kit.place([line(shirt), line(cap)]);
    await kit.takeOffSale(shirt, 'disabled');

    const kept = await kit.edited(order, [line(shirt), line(cap)], { phone: '+213555998834' });
    const usesKept = await kit.usesOf(offerId);
    const taken = await kit.edited(order, [line(cap)]);

    expect(kept.after).toMatchObject({ total: 2_570, discounts: (SHIRT_PRICE + CAP_PRICE) / 10 });
    expect(taken).toMatchObject({ delta: -1_270, after: { total: CAP_PRICE + DELIVERY, discounts: 0 } });
    expect([usesKept, await kit.usesOf(offerId)]).toEqual([1, 0]);
  });
});

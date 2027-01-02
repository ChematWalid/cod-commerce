import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { betweenPricingAndPlacing } from '../../../order-intake/tests/integration/late-change-kit';
import { packGoodsKit } from '../../../order-intake/tests/integration/pack-goods-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { PricingRepricer } from '../../infrastructure/edit/pricing-repricer.adapter';
import { goneProductsKit } from './gone-products-kit';
import { keyed, orderActionsSuite } from './order-actions-kit';
import { orderEditKit, type PreviewBody } from './order-edit-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(442, 'test-removed-while-placed', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const orders = orderEditKit(suite);
const kit = goneProductsKit(suite, orders, packGoodsKit(suite));
const line = (variantId: string, quantity = 1) => ({ variantId, quantity });

const CLIENT = {
  name: 'Amina Buyer',
  phone: '+213555442001',
  wilayaCode: '16',
  communeOns: '1601',
  deliveryType: 'home',
};

describe('an option removed while staff place or edit an order', () => {
  beforeEach(() => orders.http().asOwner(suite.fixtures.a));
  afterEach(() => {
    vi.restoreAllMocks();
  });

  const freeFromTwo = (title: string) =>
    kit.publish({
      ...{ kind: 'free_delivery', title, targets: [] },
      config: { threshold: { type: 'pieces', min: 2 } },
    });
  const lastNumber = () =>
    orders
      .http()
      .sql('SELECT last FROM business_order_sequence WHERE "businessId" = $1', [suite.fixtures.a.businessId]);
  const writtenInA = async () => ({
    ...(await orders.businessRowsOf(suite.fixtures.a.businessId)),
    vendure: await orders.http().sql('SELECT count(*)::int AS orders FROM "order"', []),
    number: await lastNumber(),
  });

  it('refuses the new order with the line, and leaves nothing behind', async () => {
    const offerId = await freeFromTwo('Two for a new order');
    const { shirt } = await kit.aShirtAndACap('New order');
    const order = { storeId: kit.store().id, orderClient: CLIENT, orderItems: [line(shirt, 2)] };
    const quote = fieldsOf(await orders.http().rest('POST', '/orders/quote', order));
    const before = await writtenInA();
    betweenPricingAndPlacing(suite.app, () => kit.takeOffSale(shirt, 'deleted'));

    const body = { ...order, expectedTotal: quote['total'] };
    const answer = await orders.http().rest('POST', '/orders', body, keyed());
    await kit.pause(offerId);

    expect([answer.status, fieldsOf(answer)['code']]).toEqual([422, C.ORDER_OUT_OF_STOCK]);
    expect(fieldsOf(answer)['lineProblems']).toEqual([{ variantId: shirt, reason: 'not-available' }]);
    expect(await writtenInA()).toEqual(before);
    expect([await kit.allocatedOf(shirt), await kit.usesOf(offerId)]).toEqual([[0], 0]);
  });

  it('refuses the edit that adds it, and the order stays as it was', async () => {
    const offerId = await freeFromTwo('Two after an edit');
    const { shirt, cap } = await kit.aShirtAndACap('Edited order');
    const order = await kit.place([line(cap)], '0555442002');
    const body = await kit.bodyWith(order, [line(cap), line(shirt)]);
    const seen = fieldsOf(await orders.preview(order.codOrderId, body)) as unknown as PreviewBody;
    const before = [await kit.everythingOf(order), await writtenInA()];
    const repricer = suite.app.get(PricingRepricer, { strict: false });
    const moveUses = repricer.moveUses.bind(repricer);
    vi.spyOn(repricer, 'moveUses').mockImplementationOnce(async (...uses) => {
      await kit.takeOffSale(shirt, 'deleted');
      return moveUses(...uses);
    });

    const answer = await orders.edit(order.codOrderId, { ...body, expectedTotal: seen.after.total });
    await kit.pause(offerId);

    expect(seen.after.shipping).toBe(0);
    expect([answer.status, fieldsOf(answer)['code']]).toEqual([422, C.EDIT_VARIANT_UNAVAILABLE]);
    expect([await kit.everythingOf(order), await writtenInA()]).toEqual(before);
    expect([await kit.allocatedOf(shirt, cap), await kit.usesOf(offerId)]).toEqual([[0, 1], 0]);
  });
});

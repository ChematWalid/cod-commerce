import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { beforeEach, describe, expect, it } from 'vitest';
import { packGoodsKit } from '../../../order-intake/tests/integration/pack-goods-kit';
import { CAP_PRICE, DELIVERY, goneProductsKit, type OffSale, SHIRT_PRICE } from './gone-products-kit';
import { orderActionsSuite } from './order-actions-kit';
import { orderEditKit } from './order-edit-kit';

const suite = orderActionsSuite(1017, 'test-order-edit-gone-products', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const orders = orderEditKit(suite);
const kit = goneProductsKit(suite, orders, packGoodsKit(suite));
const line = (variantId: string, quantity = 1) => ({ variantId, quantity });
const OFF_SALE: readonly OffSale[] = ['disabled', 'deleted'];

describe('editing an order that holds a product no longer sold (issue 809)', () => {
  beforeEach(() => orders.http().asOwner(suite.fixtures.a));

  it.each(OFF_SALE)('takes a %s product out: money, hold and history follow', async (how) => {
    const { shirt, cap } = await kit.aShirtAndACap(`Taken out ${how}`);
    const order = await kit.place([line(shirt), line(cap)]);
    await kit.takeOffSale(shirt, how);

    const seen = await kit.edited(order, [line(cap)]);

    expect(seen).toMatchObject({
      before: null,
      drift: null,
      delta: -SHIRT_PRICE,
      after: { total: CAP_PRICE + DELIVERY },
    });
    expect(await kit.allocatedOf(shirt, cap)).toEqual([0, 1]);
    expect(await orders.editRowsOf(order.codOrderId)).toMatchObject([
      { qtyChanges: [`${shirt}:1:0`], totalBefore: 2_800, totalAfter: 1_300 },
    ]);
  });
});

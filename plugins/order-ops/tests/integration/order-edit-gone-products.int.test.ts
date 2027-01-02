import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { beforeEach, describe, expect, it } from 'vitest';
import { untilOneWaitsOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import { packGoodsKit } from '../../../order-intake/tests/integration/pack-goods-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import {
  CAP_PRICE,
  DELIVERY,
  DELIVERY_TO_ORAN,
  goneProductsKit,
  type OffSale,
  ORAN,
  SHIRT_PRICE,
} from './gone-products-kit';
import { orderActionsSuite } from './order-actions-kit';
import { ORDER_ROW, orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit, type PreviewBody } from './order-edit-kit';
import type { PlacedOrder } from './order-process-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(1017, 'test-order-edit-gone-products', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const orders = orderEditKit(suite);
const dispatch = orderDispatchKit(suite, orders);
const kit = goneProductsKit(suite, orders, packGoodsKit(suite));
const line = (variantId: string, quantity = 1) => ({ variantId, quantity });
const OFF_SALE: readonly OffSale[] = ['disabled', 'deleted'];
const PLACED_TOTAL = SHIRT_PRICE + CAP_PRICE + DELIVERY;
const UNAVAILABLE = [422, C.EDIT_VARIANT_UNAVAILABLE];

const anOrder = async (name: string, shirts = 1) => {
  const { shirt, cap } = await kit.aShirtAndACap(name);
  return { shirt, cap, order: await kit.place([line(shirt, shirts), line(cap)]) };
};

describe('editing an order that holds a product no longer sold (issue 809)', () => {
  beforeEach(() => orders.http().asOwner(suite.fixtures.a));

  it.each(OFF_SALE)('takes a %s product out: money, hold and history follow', async (how) => {
    const { shirt, cap, order } = await anOrder(`Taken out ${how}`);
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
      { qtyChanges: [`${shirt}:1:0`], totalBefore: PLACED_TOTAL, totalAfter: PLACED_TOTAL - SHIRT_PRICE },
    ]);
  });

  it.each(OFF_SALE)('keeps a %s product at the price agreed while the phone is corrected', async (how) => {
    const { shirt, cap, order } = await anOrder(`Kept ${how}`);
    await orders.http().sql('UPDATE product_variant_price SET price = 1700 WHERE "variantId" = $1', [shirt]);
    await kit.takeOffSale(shirt, how);
    const moved = await dispatch.movementsOf(order.orderId);

    const seen = await kit.edited(order, [line(shirt), line(cap)], { phone: '+213555998801' });

    expect(seen).toMatchObject({ before: null, delta: 0, after: { total: PLACED_TOTAL } });
    expect(await dispatch.movementsOf(order.orderId)).toEqual(moved);
    expect(await orders.rowOf(order.codOrderId)).toMatchObject({ phoneE164: '+213555998801' });
  });

  it.each(OFF_SALE)('answers a contact edit beside a %s product, with nothing to compare', async (how) => {
    const { shirt, order } = await anOrder(`Contact ${how}`);
    await kit.takeOffSale(shirt, how);

    const answer = await orders.gql(
      `mutation ($id: String!, $input: CodOrderContactInput!) {
         editCodOrderContact(id: $id, input: $input) { before { total } drift delta after { total } } }`,
      { id: order.codOrderId, input: { name: 'Amina B.', phone: '+213555998807' } },
    );

    expect(answer.data?.['editCodOrderContact']).toEqual({
      ...{ before: null, drift: null, delta: 0, after: { total: PLACED_TOTAL } },
    });
    expect(await orders.rowOf(order.codOrderId)).toMatchObject({ phoneE164: '+213555998807' });
  });

  it.each(OFF_SALE)('charges the delivery of another wilaya beside a %s product', async (how) => {
    const { shirt, cap, order } = await anOrder(`Moved ${how}`);
    await kit.takeOffSale(shirt, how);

    const seen = await kit.edited(order, [line(shirt), line(cap)], ORAN);

    expect(seen).toMatchObject({ delta: DELIVERY_TO_ORAN - DELIVERY, after: { total: 3_000 } });
  });

  it.each(OFF_SALE)('takes one more of another product beside a %s one, and no more of it', async (how) => {
    const { shirt, cap, order } = await anOrder(`More ${how}`);
    await kit.takeOffSale(shirt, how);

    expect(await kit.refusalOf(order, [line(shirt, 2), line(cap)])).toEqual(UNAVAILABLE);
    const seen = await kit.edited(order, [line(shirt), line(cap, 2)]);

    expect(seen.after.total).toBe(PLACED_TOTAL + CAP_PRICE);
    expect(await kit.allocatedOf(shirt, cap)).toEqual([1, 2]);
  });

  it('keeps fewer of a disabled product, and not of a deleted one', async () => {
    const disabled = await anOrder('Fewer disabled', 2);
    const deleted = await anOrder('Fewer deleted', 2);
    await kit.takeOffSale(disabled.shirt, 'disabled');
    await kit.takeOffSale(deleted.shirt, 'deleted');

    const seen = await kit.edited(disabled.order, [line(disabled.shirt), line(disabled.cap)]);

    expect(seen).toMatchObject({ delta: -SHIRT_PRICE, after: { total: PLACED_TOTAL } });
    expect(await kit.allocatedOf(disabled.shirt)).toEqual([1]);
    expect(await kit.refusalOf(deleted.order, [line(deleted.shirt), line(deleted.cap)])).toEqual(UNAVAILABLE);
    expect(await kit.allocatedOf(deleted.shirt)).toEqual([2]);
  });

  it('saves what was previewed when the product is deleted in between, unless fewer are kept', async () => {
    const same = await anOrder('Deleted between', 2);
    const fewer = await anOrder('Deleted between fewer', 2);
    const bodies = [
      await kit.bodyWith(same.order, [line(same.shirt, 2), line(same.cap)], { phone: '+213555998802' }),
      await kit.bodyWith(fewer.order, [line(fewer.shirt), line(fewer.cap)]),
    ];
    for (const { shirt } of [same, fewer]) await kit.takeOffSale(shirt, 'disabled');
    const answers = [];
    for (const [index, { order, shirt }] of [same, fewer].entries()) {
      const seen = fieldsOf(await orders.preview(order.codOrderId, bodies[index])) as unknown as PreviewBody;
      await kit.takeOffSale(shirt, 'deleted');
      answers.push(await orders.edit(order.codOrderId, { ...bodies[index], expectedTotal: seen.after.total }));
    }

    expect(answers.map((answer) => [answer.status, fieldsOf(answer)['code']])).toEqual([[200, undefined], UNAVAILABLE]);
    await kit.expectOneTotal(same.order, PLACED_TOTAL + SHIRT_PRICE);
    await kit.expectOneTotal(fewer.order, PLACED_TOTAL + SHIRT_PRICE);
  });

  it('never takes the last of the goods below a manual discount', async () => {
    const { shirt, cap, order } = await anOrder('Discounted');
    await kit.takeOffSale(shirt, 'disabled');
    const added = await orders.http().rest('POST', `/orders/${order.codOrderId}/discounts`, {
      ...{ amount: 900, note: 'Late', expectedTotal: PLACED_TOTAL },
    });

    expect(added.status).toBe(201);
    expect(await kit.refusalOf(order, [line(cap)])).toEqual([422, C.MANUAL_DISCOUNT_EXCEEDS_GOODS]);
  });

  it.each(OFF_SALE)('confirms and sends a %s product that was kept', async (how) => {
    const { shirt, cap, order } = await anOrder(`Sent ${how}`);
    await kit.takeOffSale(shirt, how);
    await kit.edited(order, [line(shirt), line(cap)], { phone: '+213555998803' });

    const confirmed = await orders.http().rest('POST', `/orders/confirm/${order.codOrderId}`);
    const opening = await dispatch.open(suite.fixtures.a, { codOrderId: order.codOrderId, storeId: kit.store().id });

    expect(confirmed.status, JSON.stringify(confirmed.body)).toBe(200);
    expect(opening.kind).toBe('opened');
    expect(await orders.stockOf(shirt)).toEqual({ onHand: 9, allocated: 0 });
  });

  it('refuses an edit that arrives while the order is being sent', async () => {
    const { shirt, cap, order } = await anOrder('Raced');
    await kit.takeOffSale(shirt, 'disabled');
    await orders.move(kit.store(), order.orderId, 'Confirmed');
    const body = await kit.bodyWith(order, [line(cap)]);
    let editing: ReturnType<typeof orders.edit> | undefined;

    await dispatch.openPaused(suite.fixtures.a, { codOrderId: order.codOrderId, storeId: kit.store().id }, async () => {
      editing = orders.edit(order.codOrderId, { ...body, expectedTotal: CAP_PRICE + DELIVERY });
      await untilOneWaitsOnALock(suite.app, ORDER_ROW);
    });
    const answer = await editing;

    expect([answer?.status, answer === undefined ? null : fieldsOf(answer)['code']]).toEqual([
      409,
      C.ORDER_NOT_EDITABLE,
    ]);
    await kit.expectOneTotal(order, PLACED_TOTAL);
  });

  it('agrees a price only for what this order holds, and only to its own business', async () => {
    const { shirt, cap, order } = await anOrder('Mine');
    const other = await anOrder('Not mine');
    const elsewhere = [suite.fixtures.a.stores[1], suite.fixtures.b.stores[0]].map((store) => orders.variantOf(store));
    await kit.takeOffSale(shirt, 'disabled');
    await kit.takeOffSale(other.shirt, 'disabled');
    for (const variantId of elsewhere) await kit.takeOffSale(variantId, 'disabled');

    for (const variantId of [other.shirt, ...elsewhere]) {
      expect(await kit.refusalOf(order, [line(shirt), line(cap), line(variantId)])).toEqual(UNAVAILABLE);
    }
    await orders.http().asOwner(suite.fixtures.b);
    expect(await kit.refusalOf(order, [line(cap)])).toEqual([404, C.ORDER_NOT_FOUND]);
  });
});

describe('merging two orders of a product no longer sold (issue 809)', () => {
  beforeEach(() => orders.http().asOwner(suite.fixtures.a));

  const twins = async (name: string, phone: string) => {
    const { shirt, cap } = await kit.aShirtAndACap(name);
    const older = await kit.place([line(shirt), line(cap)], phone);
    await orders.http().sql('UPDATE product_variant_price SET price = 1700 WHERE "variantId" = $1', [shirt]);
    return { shirt, cap, older, newer: await kit.place([line(shirt)], phone) };
  };
  const merge = ({ codOrderId }: PlacedOrder) => orders.http().rest('POST', `/orders/${codOrderId}/merge`);

  it('keeps the disabled units of both, at the lower price agreed', async () => {
    const { shirt, cap, older, newer } = await twins('Merged disabled', '0555998811');
    await kit.takeOffSale(shirt, 'disabled');

    const answer = await merge(newer);

    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    await kit.expectOneTotal(older, PLACED_TOTAL + SHIRT_PRICE);
    expect(await kit.allocatedOf(shirt, cap)).toEqual([2, 1]);
    expect(await orders.rowOf(newer.codOrderId)).toMatchObject({ status: 'Cancelled' });
  });

  it('refuses to add up a deleted product, and leaves both orders as they were', async () => {
    const { shirt, cap, older, newer } = await twins('Merged deleted', '0555998812');
    await kit.takeOffSale(shirt, 'deleted');
    const before = [await kit.everythingOf(older), await kit.everythingOf(newer)];

    const answer = await merge(newer);

    expect([answer.status, fieldsOf(answer)['code']]).toEqual(UNAVAILABLE);
    expect([await kit.everythingOf(older), await kit.everythingOf(newer)]).toEqual(before);
    expect(await kit.allocatedOf(shirt, cap)).toEqual([2, 1]);
  });
});

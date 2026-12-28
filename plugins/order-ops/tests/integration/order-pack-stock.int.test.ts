import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { type PackOfShirtAndCap, packGoodsKit, packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { keyed, orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit } from './order-edit-kit';
import type { PlacedOrder } from './order-process-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(922, 'test-order-pack-stock', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const dispatch = orderDispatchKit(suite, kit);
const goods = packGoodsKit(suite);
const a = () => suite.fixtures.a;
const store = (): StoreFixture => a().stores[0];

const placed = async (orderItems: Parameters<typeof goods.place>[1]): Promise<PlacedOrder> => {
  const codOrderId = await goods.place(store(), orderItems);
  return { codOrderId, orderId: String((await kit.rowOf(codOrderId))['orderId']) };
};
const anOrderOfTwo = async (name: string): Promise<PackOfShirtAndCap & { readonly order: PlacedOrder }> => {
  const made = await goods.aShirtAndCap(store(), name);
  return { ...made, order: await placed([packLine(made.pack, [made.red, made.cap], 2)]) };
};
const stockOf = async ({ red, cap, pack }: PackOfShirtAndCap) => ({
  red: await kit.stockOf(red),
  cap: await kit.stockOf(cap),
  pack: await kit.stockOf(pack),
});
const CLIENT = {
  name: 'Amina Buyer',
  phone: '+213555123456',
  wilayaCode: '16',
  communeOns: '1601',
  deliveryType: 'home',
};
const UNTOUCHED = { onHand: 0, allocated: 0 };
const each = (stock: { onHand: number; allocated: number }) => ({ red: stock, cap: stock, pack: UNTOUCHED });

describe("the stock of an order's packs", () => {
  it("cancel and restore move the products' stock and nothing of the pack's", async () => {
    // Arrange
    const made = await anOrderOfTwo('Cancelled');
    const { codOrderId } = made.order;
    await kit.http().asOwner(a());
    const held = await stockOf(made);

    // Act
    const cancelled = await kit.rest('POST', `/orders/cancel/${codOrderId}`, {});
    const free = await stockOf(made);
    const restored = await kit.rest('PATCH', `/orders/${codOrderId}`, { status: 'pending' });

    // Assert
    expect([cancelled.status, restored.status]).toEqual([200, 200]);
    expect(held).toEqual(each({ onHand: 10, allocated: 2 }));
    expect(free).toEqual(each({ onHand: 10, allocated: 0 }));
    expect(await stockOf(made)).toEqual(held);
    await goods.expectStockMatchesUnits(codOrderId);
  });

  it("dispatch and undispatch move the products' stock and nothing of the pack's", async () => {
    // Arrange
    const made = await anOrderOfTwo('Dispatched');
    await kit.move(store(), made.order.orderId, 'Confirmed');
    const order = { ...made.order, storeId: store().id };

    // Act
    const fulfilmentId = await dispatch.opened(a(), order);
    await dispatch.ship(a(), { ...order, fulfilmentId });
    const gone = await stockOf(made);
    await dispatch.undispatch(a(), { ...order, fulfilmentId, actor: { actorKind: 'staff' } });

    // Assert
    expect(gone).toEqual(each({ onHand: 8, allocated: 0 }));
    expect(await stockOf(made)).toEqual(each({ onHand: 10, allocated: 2 }));
    await goods.expectStockMatchesUnits(order.codOrderId);
  });
});

describe('staff at work on an order with packs', () => {
  it('a duplicate records the same products under its own lines', async () => {
    // Arrange
    const { red, cap, order } = await anOrderOfTwo('Duplicated');
    await kit.http().asOwner(a());
    const source = await kit.http().rest('GET', `/orders/${order.codOrderId}/duplicate-prefill`);
    const { items } = source.body as { items: { variantId: string; quantity: number; contents?: unknown }[] };
    const orderItems = items.map(({ variantId, quantity, contents }) => ({ variantId, quantity, contents }));

    // Act
    const answer = await kit
      .http()
      .rest('POST', `/orders/${order.codOrderId}/duplicate`, { orderClient: CLIENT, orderItems }, keyed());

    // Assert
    expect(answer.status, JSON.stringify(answer.body)).toBe(201);
    const id = String(fieldsOf(answer)['id']);
    expect((await goods.itemsOf(id)).flatMap(({ components }) => components)).toMatchObject([
      { variantId: red, quantity: 2, shareTotal: 3_200 },
      { variantId: cap, quantity: 2, shareTotal: 1_600 },
    ]);
    await goods.expectStockMatchesUnits(id);
    await goods.expectStockMatchesUnits(order.codOrderId);
  });

  it('a manual discount on two colours of one pack touches neither the lines nor the stock', async () => {
    // Arrange
    const { pack, red, blue, cap } = await goods.aShirtAndCap(store(), 'Discounted');
    const { codOrderId } = await placed([packLine(pack, [red, cap]), packLine(pack, [blue, cap])]);
    const lines = await goods.vendureLinesOf(codOrderId);
    const { total } = await kit.rowOf(codOrderId);
    await kit.http().asOwner(a());

    // Act
    const body = { amount: 500, note: 'Late delivery', expectedTotal: total };
    const answer = await kit.http().rest('POST', `/orders/${codOrderId}/discounts`, body);

    // Assert
    expect(answer.status, JSON.stringify(answer.body)).toBe(201);
    expect(await goods.vendureLinesOf(codOrderId)).toEqual(lines);
    await goods.expectStockMatchesUnits(codOrderId);
  });

  it('an edit that takes the pack out frees its products and leaves the same shirt sold alone held', async () => {
    // Arrange
    const made = await goods.aShirtAndCap(store(), 'Taken out');
    const alone = { variantId: made.red, quantity: 1 };
    const { codOrderId } = await placed([packLine(made.pack, [made.red, made.cap], 2), alone]);
    await kit.http().asOwner(a());

    // Act
    const { answer } = await kit.editAtPreview(codOrderId, await kit.bodyOf(codOrderId, [alone]));

    // Assert
    expect(answer.status, JSON.stringify(answer.body)).toBe(200);
    const free = { onHand: 10, allocated: 0 };
    expect(await stockOf(made)).toEqual({ red: { onHand: 10, allocated: 1 }, cap: free, pack: UNTOUCHED });
    await goods.expectStockMatchesUnits(codOrderId);
  });
});

import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import type { StoreFixture } from '@cod/testing';
import { ItemsAlreadyFulfilledError, OrderService } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { aTrackedVariant } from '../../../order-intake/tests/integration/order-mechanics-kit';
import { ORDER_OPS_ERROR_CODES as C } from '../../domain/constants';
import { orderActionsSuite } from './order-actions-kit';
import { orderDispatchKit } from './order-dispatch-kit';
import { orderEditKit } from './order-edit-kit';
import { orderProcessKit } from './order-process-kit';
import { fieldsOf } from './settings-api-kit';

const suite = orderActionsSuite(951, 'test-order-dispatch', {
  plugins: [RbacPlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const kit = orderEditKit(suite);
const dispatch = orderDispatchKit(suite, kit);

describe('ORDER_DISPATCH: an order through its fulfilment (P5.S1, D5111)', () => {
  const a = () => suite.fixtures.a;
  const store = (): StoreFixture => a().stores[0];
  const stock = () => kit.stockOf(kit.variantOf(store()));

  it('ships a confirmed order: one status row by the platform, the tracking code, the stock sold once', async () => {
    // Arrange
    const order = await dispatch.confirmed(store(), 2);
    const before = await stock();
    const events = await kit.eventsOf(order.codOrderId);

    // Act
    const fulfilmentId = await dispatch.opened(a(), order);
    const open = { status: (await kit.rowOf(order.codOrderId))['status'], stock: await stock() };
    await dispatch.ship(a(), { ...order, fulfilmentId });

    // Assert
    const sold = { onHand: before.onHand - 2, allocated: before.allocated - 2 };
    expect(open).toEqual({ status: 'Confirmed', stock: sold });
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Shipped' });
    expect(await stock()).toEqual(sold);
    expect(await kit.eventsOf(order.codOrderId)).toEqual([...events, 'Confirmed>Shipped/system']);
    expect(await dispatch.fulfilmentsOf(order.orderId)).toEqual([
      { id: fulfilmentId, state: 'Shipped', trackingCode: 'TRK-1', units: 2 },
    ]);
    expect(await dispatch.movementsOf(order.orderId)).toEqual([
      { type: 'ALLOCATION', quantity: 2 },
      { type: 'SALE', quantity: -2 },
    ]);
  });

  it('answers the live fulfilment when opened again', async () => {
    // Arrange
    const order = await dispatch.confirmed(store());
    const first = await dispatch.opened(a(), order);
    const sold = await stock();

    // Act
    const second = await dispatch.opened(a(), order);

    // Assert
    expect(second).toBe(first);
    expect(await stock()).toEqual(sold);
    expect(await dispatch.fulfilmentsOf(order.orderId)).toHaveLength(1);
  });

  it('gives a tracked variant back exactly on release, once, and lets the order be opened or cancelled after', async () => {
    // Arrange
    const unplaced = await stock();
    const order = await dispatch.confirmed(store(), 2);
    const before = await stock();
    const fulfilmentId = await dispatch.opened(a(), order);
    const unitsWhileOpen = await dispatch.allocatedUnits(order.orderId);

    // Act
    await dispatch.release(a(), { ...order, fulfilmentId });
    const once = { stock: await stock(), units: await dispatch.allocatedUnits(order.orderId) };
    await dispatch.release(a(), { ...order, fulfilmentId });
    const twice = { stock: await stock(), units: await dispatch.allocatedUnits(order.orderId) };

    // Assert
    expect({ ...once, unitsWhileOpen }).toEqual({ stock: before, units: 2, unitsWhileOpen: 0 });
    expect(twice).toEqual(once);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Confirmed' });
    expect(await dispatch.movementsOf(order.orderId)).toEqual([
      { type: 'ALLOCATION', quantity: 2 },
      { type: 'SALE', quantity: -2 },
      { type: 'CANCELLATION', quantity: 2 },
      { type: 'ALLOCATION', quantity: 2 },
    ]);
    const again = await dispatch.opened(a(), order);
    expect(again).not.toBe(fulfilmentId);
    await dispatch.release(a(), { ...order, fulfilmentId: again });
    expect(await stock()).toEqual(before);
    await kit.move(store(), order.orderId, 'Cancelled');
    expect(await stock()).toEqual(unplaced);
  });

  it('refuses a cancel while the fulfilment is open', async () => {
    // Arrange
    const order = await dispatch.confirmed(store());
    await dispatch.opened(a(), order);
    await kit.http().asOwner(a());

    // Act
    const answer = await kit.http().rest('POST', `/orders/cancel/${order.codOrderId}`, {});

    // Assert
    expect(fieldsOf(answer)['code']).toBe(C.CANCEL_FULFILMENT_FIRST);
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({ status: 'Confirmed' });
  });

  it('leaves a fulfilment alone that is released once shipped', async () => {
    // Arrange
    const order = await dispatch.confirmed(store());
    const fulfilmentId = await dispatch.opened(a(), order);
    await dispatch.ship(a(), { ...order, fulfilmentId });
    const sold = await stock();

    // Act
    await dispatch.release(a(), { ...order, fulfilmentId });

    // Assert
    expect(await dispatch.fulfilmentsOf(order.orderId)).toMatchObject([{ state: 'Shipped' }]);
    expect(await stock()).toEqual(sold);
  });

  it('refuses a pending and a cancelled order as not confirmed', async () => {
    // Arrange
    const order = { ...(await kit.place(store())), storeId: store().id };

    // Act
    const pending = await dispatch.open(a(), order);
    await kit.move(store(), order.orderId, 'Cancelled');
    const cancelled = await dispatch.open(a(), order);

    // Assert
    const refused = { kind: 'refused', reason: 'notConfirmed' };
    expect([pending, cancelled]).toEqual([refused, refused]);
    expect(await dispatch.fulfilmentsOf(order.orderId)).toEqual([]);
  });

  it('refuses an order whose stock on hand is gone, and writes nothing', async () => {
    // Arrange
    const variantId = await aTrackedVariant(suite.app, store(), 'Last scarf', { listPrice: 900, stockOnHand: 1 });
    const order = { ...(await orderProcessKit(suite).place(store(), variantId)), storeId: store().id };
    await kit.move(store(), order.orderId, 'Confirmed');
    await kit.http().sql('UPDATE stock_level SET "stockOnHand" = 0 WHERE "productVariantId" = $1', [variantId]);

    // Act
    const opening = await dispatch.open(a(), order);

    // Assert
    expect(opening).toEqual({ kind: 'refused', reason: 'stockShort' });
    expect(await dispatch.fulfilmentsOf(order.orderId)).toEqual([]);
  });

  it('throws on any other refusal of Vendure', async () => {
    // Arrange
    const order = await dispatch.confirmed(store());
    const create = vi.spyOn(suite.app.get(OrderService), 'createFulfillment');
    create.mockResolvedValueOnce(new ItemsAlreadyFulfilledError());

    // Act
    const opening = dispatch.open(a(), order);

    // Assert
    await expect(opening).rejects.toThrow('ITEMS_ALREADY_FULFILLED_ERROR');
    create.mockRestore();
  });

  it('leaves out a line an edit took off the order', async () => {
    // Arrange
    const variantId = await aTrackedVariant(suite.app, store(), 'Swapped in', { listPrice: 2_500, stockOnHand: 5 });
    const order = await dispatch.confirmed(store(), 2);
    await kit.http().asOwner(a());
    const swapped = await kit.editAtPreview(
      order.codOrderId,
      await kit.bodyOf(order.codOrderId, [{ variantId, quantity: 1 }]),
    );

    // Act
    await dispatch.opened(a(), order);

    // Assert
    expect(swapped.answer.status).toBe(200);
    expect((await kit.vendureOf(order.orderId)).lines.map((line) => line.quantity)).toEqual([0, 1]);
    expect(await dispatch.fulfilmentsOf(order.orderId)).toMatchObject([{ state: 'Pending', units: 1 }]);
  });

  it('sends the carrier the edited buyer, which the Vendure order does not have (#509)', async () => {
    // Arrange
    const order = await dispatch.confirmed(store());
    await kit.http().asOwner(a());
    const lines = [{ variantId: kit.variantOf(store()), quantity: 1 }];
    const body = await kit.bodyOf(order.codOrderId, lines);
    const buyer = { name: 'Edited Buyer', phone: '+213555998877', address: '9 rue Edited', note: 'Edited note' };
    const { answer } = await kit.editAtPreview(order.codOrderId, { ...body, client: { ...body.client, ...buyer } });

    // Act
    const found = await dispatch.buyerFactsOf(a(), order);

    // Assert
    expect(answer.status).toBe(200);
    expect(found).toMatchObject([
      {
        recipient: { name: buyer.name, phoneE164: buyer.phone, address: buyer.address },
        buyerNote: buyer.note,
        items: [{ label: `Kaftan ${store().id}`, quantity: 1 }],
      },
    ]);
    const [vendure] = await kit
      .http()
      .sql<{ address: unknown }>('SELECT "shippingAddress" AS address FROM "order" WHERE id = $1', [order.orderId]);
    expect(JSON.stringify(vendure?.address)).not.toMatch(/Edited|998877/);
  });

  it('is never a staff touch, even in the request of the member who dispatches (D4413)', async () => {
    // Arrange
    const order = await dispatch.confirmed(store());
    await kit
      .http()
      .sql(`UPDATE cod_order SET "lastTouchedAt" = '2026-12-01Z', "lastTouchedById" = 77 WHERE id = $1`, [
        order.codOrderId,
      ]);
    const staff = await dispatch.ownerContext(a());

    // Act
    const fulfilmentId = await dispatch.opened(a(), order, staff);
    await dispatch.ship(a(), { ...order, fulfilmentId }, staff);

    // Assert
    expect(staff.activeUserId).toBeDefined();
    expect((await kit.eventsOf(order.codOrderId)).at(-1)).toBe('Confirmed>Shipped/system');
    expect(await kit.rowOf(order.codOrderId)).toMatchObject({
      status: 'Shipped',
      lastTouchedAt: new Date('2026-12-01T00:00:00.000Z'),
      lastTouchedById: 77,
    });
  });

  it("finds neither business A's order from B, nor under another store, nor another order's fulfilment", async () => {
    // Arrange
    const { b } = suite.fixtures;
    const order = await dispatch.confirmed(store());
    const other = await dispatch.confirmed(store());
    const fulfilmentId = await dispatch.opened(a(), order);
    const before = { row: await kit.rowOf(order.codOrderId), stock: await stock() };
    const elsewhere = { ...order, storeId: a().stores[1].id };

    // Act
    const calls = await Promise.allSettled([
      dispatch.open(b, other),
      dispatch.open(b, { ...other, storeId: b.stores[0].id }),
      dispatch.ship(b, { ...order, fulfilmentId }),
      dispatch.release(b, { ...order, fulfilmentId }),
      dispatch.release(a(), { ...elsewhere, fulfilmentId }),
      dispatch.release(a(), { ...other, fulfilmentId }),
      dispatch.ship(a(), { ...other, fulfilmentId }),
    ]);

    // Assert
    expect(calls.map((call) => (call.status === 'rejected' ? (call.reason as { code?: string }).code : 'ok'))).toEqual(
      calls.map(() => C.ORDER_NOT_FOUND),
    );
    expect({ row: await kit.rowOf(order.codOrderId), stock: await stock() }).toEqual(before);
    expect(await dispatch.fulfilmentsOf(other.orderId)).toEqual([]);
    expect(await dispatch.fulfilmentsOf(order.orderId)).toMatchObject([{ state: 'Pending' }]);
  });
});

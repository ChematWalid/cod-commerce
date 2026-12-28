import { ParcelRepository } from '@cod/plugin-carriers';
import { describe, expect, it } from 'vitest';
import { refusing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(1019);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const actor = { actorKind: 'staff' as const };

const left = (unitCost: number | null, parcelId: string | null, quantity = 2) => ({
  reason: 'order_dispatched',
  direction: 'out',
  quantity,
  unitCost,
  parcelId,
});
const back = (unitCost: number | null, parcelId: string | null, quantity = 2) => ({
  ...left(unitCost, parcelId, quantity),
  reason: 'dispatch_cancelled',
  direction: 'in',
});

describe('stock follows dispatch, undispatch and cancel', { timeout: TEST_TIMEOUT_MS }, () => {
  it('a dispatched order lowers the shelf once, with the order, the parcel and the buy price', async () => {
    const { variantId } = await kit.counted('Dispatched');
    const order = await kit.ordered(variantId);

    const parcelId = await kit.handed(order);
    const topics = await kit.consume(order);
    await kit.consume(order);

    expect([...topics].sort()).toEqual(['order.dispatched', 'order.fulfilment_changed']);
    expect(await kit.historyOf(order)).toEqual([left(900, parcelId)]);
    expect(await kit.goodsOutOf(order)).toMatchObject({ outQty: 2, journalledNet: 0, unitCost: 900, parcelId });
    expect(
      await kit.sql('SELECT "journalledNet" FROM goods_out_place WHERE "codOrderId" = $1', [order.codOrderId]),
    ).toEqual([{ journalledNet: 2 }]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 3, allocated: 0 });
    expect(await stock.eventsOf(variantId)).toEqual(['received', 'order_dispatched']);
    await kit.expectBooksToAgree(variantId);
  });

  it('a dispatch the carrier refuses leaves no movement, also when an event is handled before the refusal', async () => {
    const { variantId } = await kit.counted('Refused by the carrier');
    const order = await kit.ordered(variantId);
    const cancelled = { orderId: order.orderId, codOrderId: order.codOrderId, storeId: order.storeId };
    const move = { from: 'Confirmed', to: 'Cancelled', at: new Date().toISOString(), actorKind: 'staff' };

    await kit.handed(order, async (input, make) => {
      await kit.deliver('order.canceled', { ...cancelled, ...move });
      return refusing('carrierRejected')(input, make);
    });
    await kit.consume(order);

    expect((await kit.movesOf(order)).map(({ units }) => units)).toEqual([2, -2]);
    expect([await kit.historyOf(order), await kit.goodsOutOf(order)]).toEqual([[], undefined]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['Shipped', async () => Promise.resolve()],
    [
      'Confirmed, its fulfilment delivered by hand',
      (order: ConfirmedOrder & { fulfilmentId: string }) => kit.port.byHand(kit.a(), order.fulfilmentId, 'Delivered'),
    ],
  ] as const)('an undispatch brings the units of an order back once: %s', async (state, before) => {
    const { variantId } = await kit.counted(`Undispatched ${state}`);
    const confirmed = await kit.ordered(variantId);
    const order = { ...confirmed, fulfilmentId: await kit.port.opened(kit.a(), confirmed) };
    await before(order);
    if (state === 'Shipped') await kit.port.ship(kit.a(), order);
    await kit.consume(order);
    const whileOut = await kit.historyOf(order);

    await kit.port.undispatch(kit.a(), { ...order, actor });
    await kit.consume(order);
    await kit.consume(order);

    expect(whileOut).toEqual([left(900, null)]);
    expect(await kit.historyOf(order)).toEqual([left(900, null), back(900, null)]);
    expect(await kit.goodsOutOf(order)).toMatchObject({ outQty: 0, journalledNet: 0 });
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });

  it("a sent fulfilment is not cancelled in Vendure's admin, and its undispatch brings the units back once", async () => {
    const { variantId } = await kit.counted('Cancelled in the admin');
    const order = await kit.ordered(variantId);
    const parcelId = await kit.handed(order);
    await kit.consume(order);
    const written = async () => ({
      level: await kit.levelOf(variantId),
      history: await kit.historyOf(order),
      moves: await kit.movesOf(order),
      told: await kit.publishedOf(order),
    });
    const before = await written();

    await expect(kit.moveFulfilment(order, 'Cancelled')).rejects.toThrow('order-ops.parcel-live');
    const afterRefusal = await written();
    await kit.undispatched(order, parcelId);
    await kit.consume(order);
    await kit.consume(order);

    expect(afterRefusal).toEqual(before);
    expect(before.level).toEqual({ onHand: 3, allocated: 0 });
    expect(await kit.historyOf(order)).toEqual([left(900, parcelId), back(900, parcelId)]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 2 });
    await kit.expectBooksToAgree(variantId);
  });

  it("a live parcel of business A stops A's cancel only: B cancels one sent without a parcel", async () => {
    const { variantId } = await kit.counted('In the truck of business A');
    const order = await kit.ordered(variantId);
    await kit.handed(order);
    const orderB = await kit.ordered(orders.variantOf(kit.storeOf(kit.b())), 1, kit.b());
    const fulfilmentId = await kit.port.opened(kit.b(), orderB);
    await kit.port.ship(kit.b(), { ...orderB, fulfilmentId });
    const hasLive = async (business: ReturnType<typeof kit.a>) =>
      suite.app.get(ParcelRepository).hasLive(await dispatching.api().scopeOf(business), order.codOrderId);

    await kit.port.byHand(kit.b(), fulfilmentId, 'Cancelled');
    await expect(kit.moveFulfilment(order, 'Cancelled')).rejects.toThrow('order-ops.parcel-live');

    expect([await hasLive(kit.a()), await hasLive(kit.b())]).toEqual([true, false]);
    expect(await kit.port.fulfilmentsOf(orderB.orderId)).toMatchObject([{ state: 'Cancelled' }]);
    expect(await kit.port.fulfilmentsOf(order.orderId)).toMatchObject([{ state: 'Shipped' }]);
  });

  it('goods that leave again by hand name no old parcel, when both moves are heard at once', async () => {
    const { variantId } = await kit.counted('Sent again by hand');
    const order = await kit.ordered(variantId);
    const parcelId = await kit.handed(order);
    await kit.consume(order);
    const first = await kit.goodsOutOf(order);

    await kit.undispatched(order, parcelId);
    const fulfilmentId = await kit.port.opened(kit.a(), order);
    await kit.port.ship(kit.a(), { ...order, fulfilmentId });
    await kit.consume(order);

    const again = await kit.goodsOutOf(order);
    expect([first?.['parcelId'], again?.['parcelId']]).toEqual([parcelId, null]);
    expect(Number(again?.['dispatchedAt'])).toBeGreaterThan(Number(first?.['dispatchedAt']));
    expect(await kit.historyOf(order)).toEqual([left(900, parcelId)]);
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['each event heard in its turn', true],
    ['every event heard at the end', false],
  ])('a second dispatch freezes the new price and parcel, %s', async (_case, isHeardAtOnce) => {
    const { variantId, itemId } = await kit.counted(`Dispatched twice, ${String(isHeardAtOnce)}`);
    const order = await kit.ordered(variantId);
    const first = await kit.handed(order);
    if (isHeardAtOnce) await kit.consume(order);
    await kit.undispatched(order, first);
    if (isHeardAtOnce) await kit.consume(order);
    await stock.edit(itemId, { price: 1_000 });

    const second = await kit.handed(order);
    await kit.consume(order);

    expect(await kit.goodsOutOf(order)).toMatchObject({ outQty: 2, unitCost: 1_000, parcelId: second });
    expect(await kit.historyOf(order)).toEqual(
      isHeardAtOnce ? [left(900, first), back(900, first), left(1_000, second)] : [left(1_000, second)],
    );
    await kit.expectBooksToAgree(variantId);
  });

  it("a later buy price leaves the order's cost as it was, also when it changes before the event is handled", async () => {
    const { variantId, itemId } = await kit.counted('Price changed later');
    const order = await kit.ordered(variantId);
    const parcelId = await kit.handed(order);

    await stock.edit(itemId, { price: 1_500 });
    await kit.consume(order);
    await stock.edit(itemId, { price: 2_000 });
    await kit.consume(order);

    expect(await kit.historyOf(order)).toEqual([left(900, parcelId)]);
    expect(await kit.costsOf(order)).toEqual([
      {
        ...{ codOrderId: order.codOrderId, variantId, dispatchedQty: 2, restockedQty: 0, damagedQty: 0 },
        ...{ isCounted: true, unitCost: 900 },
      },
    ]);
  });

  it('a sale, a stop, a new start and a new price before the event is handled: one row, at the price at dispatch, and the new count stands', async () => {
    const { variantId, itemId } = await kit.counted('Counted again meanwhile');
    const order = await kit.ordered(variantId);
    const parcelId = await kit.handed(order);
    await stock.stop(itemId);
    await stock.counted({ variantId, quantity: 7, price: 1_200 });

    await kit.consume(order);
    await kit.consume(order);

    expect(await kit.historyOf(order)).toEqual([left(900, parcelId)]);
    expect((await kit.costsOf(order))[0]?.unitCost).toBe(900);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 7, allocated: 0 });
  });
});

describe('goods sold without inventory', { timeout: TEST_TIMEOUT_MS }, () => {
  it('leave a row that changes no stock figure, history or event', async () => {
    const variantId = await kit.aProduct('Never counted');
    const before = { level: await kit.levelOf(variantId), totals: await kit.totalsOf() };
    const order = await kit.ordered(variantId);

    await kit.handed(order);
    await kit.consume(order);

    expect(await kit.movesOf(order)).toEqual([{ units: 2, isCounted: false, unitCost: null }]);
    expect(await kit.costsOf(order)).toMatchObject([{ dispatchedQty: 2, isCounted: false, unitCost: null }]);
    expect([await kit.historyOf(order), await stock.eventsOf(variantId)]).toEqual([[], []]);
    expect({ level: await kit.levelOf(variantId), totals: await kit.totalsOf() }).toEqual(before);
  });

  it('sold uncounted, taken back counted, dispatched again: the shelf rises once and falls once', async () => {
    const variantId = await kit.aProduct('Counted while away');
    const order = await kit.ordered(variantId, 1);
    const first = await kit.handed(order);
    await kit.consume(order);
    await stock.counted({ variantId, quantity: 5, price: 900 });
    const { atCarrier } = await kit.totalsOf();

    await kit.undispatched(order, first);
    await kit.consume(order);
    const taken = await kit.historyOf(order);
    const onShelf = await kit.levelOf(variantId);
    await kit.expectBooksToAgree(variantId);
    const second = await kit.handed(order);
    await kit.consume(order);

    expect(taken).toEqual([back(null, first, 1)]);
    expect(onShelf).toEqual({ onHand: 6, allocated: 1 });
    expect(await kit.historyOf(order)).toEqual([back(null, first, 1), left(900, second, 1)]);
    expect(await kit.levelOf(variantId)).toEqual({ onHand: 5, allocated: 0 });
    expect((await kit.totalsOf()).atCarrier).toEqual({
      units: atCarrier.units + 1,
      value: atCarrier.value + 900n,
      unitsWithoutPrice: atCarrier.unitsWithoutPrice,
    });
    await kit.expectBooksToAgree(variantId);
  });

  it('sold counted, taken back uncounted: nothing is at the carrier and no unit is invented', async () => {
    const { variantId, itemId } = await kit.counted('No longer counted');
    const order = await kit.ordered(variantId);
    const { atCarrier } = await kit.totalsOf();
    const parcelId = await kit.handed(order);
    await kit.consume(order);
    await stock.stop(itemId);
    const { onHand } = await kit.levelOf(variantId);

    await kit.undispatched(order, parcelId);
    await kit.consume(order);

    expect(await kit.historyOf(order)).toEqual([left(900, parcelId)]);
    expect((await kit.movesOf(order)).map(({ units, isCounted }) => [units, isCounted])).toEqual([
      [2, true],
      [-2, false],
    ]);
    expect((await kit.levelOf(variantId)).onHand).toBe(onHand);
    expect((await kit.totalsOf()).atCarrier).toEqual(atCarrier);
  });
});

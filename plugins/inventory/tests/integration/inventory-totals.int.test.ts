import { ORDER_NOT_FOUND_CODE } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import type { InventoryTotals } from '../../index';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(1022);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);

const changeOf = (before: InventoryTotals, after: InventoryTotals) => {
  const of = (key: keyof InventoryTotals) => [
    after[key].units - before[key].units,
    after[key].value - before[key].value,
    after[key].unitsWithoutPrice - before[key].unitsWithoutPrice,
  ];
  return { onShelf: of('onShelf'), sellable: of('sellable'), atCarrier: of('atCarrier'), damaged: of('damaged') };
};
const NOTHING = [0, 0n, 0];

describe('stock at buy price', { timeout: TEST_TIMEOUT_MS }, () => {
  const aReturnOf = async (order: ConfirmedOrder, parcelId: string | null, returnId: string): Promise<void> => {
    await kit.sql(
      `INSERT INTO return_record
         (id, "businessId", "storeId", "codOrderId", kind, state, "openedAt", "createdAt", "parcelId")
       VALUES ($1, $2, $3, $4, 'after-delivery', 'open', now(), now(), $5)`,
      [returnId, kit.a().businessId, order.storeId, order.codOrderId, parcelId],
    );
    await kit.sql(
      `INSERT INTO goods_back (id, "businessId", "storeId", "codOrderId", "variantId", "returnId", "restockedQty",
         "damagedQty", "missingQty", "missingSince")
       SELECT $1, "businessId", "storeId", "codOrderId", "variantId", $1, 1, 1, 1, now()
       FROM goods_out WHERE "codOrderId" = $2`,
      [returnId, order.codOrderId],
    );
  };

  it('moves from the shelf to the carrier with a dispatch, and leaves with the delivery', async () => {
    const start = await kit.totalsOf();
    const { variantId } = await kit.counted('Valued');
    const order = await kit.ordered(variantId);
    const held = await kit.totalsOf();
    const parcelId = await kit.handed(order);
    await kit.consume(order);
    const sent = await kit.totalsOf();
    await kit.hear(parcelId, 'delivered');

    expect(changeOf(start, held)).toEqual({
      onShelf: [5, 4_500n, 0],
      sellable: [3, 2_700n, 0],
      atCarrier: NOTHING,
      damaged: NOTHING,
    });
    const left = { onShelf: [-2, -1_800n, 0], sellable: NOTHING, damaged: NOTHING };
    expect(changeOf(held, sent)).toEqual({ ...left, atCarrier: [2, 1_800n, 0] });
    expect(changeOf(held, await kit.totalsOf())).toEqual({ ...left, atCarrier: NOTHING });
  });

  it('are at the carrier from the sale on, whatever the order says and whoever has heard of it', async () => {
    const { variantId } = await kit.counted('Delivered by hand before its dispatch commits');
    const confirmed = await kit.ordered(variantId);
    const before = await kit.totalsOf();
    const atCarrier = async () => changeOf(before, await kit.totalsOf()).atCarrier;

    const order = { ...confirmed, fulfilmentId: await kit.port.opened(kit.a(), confirmed) };
    const pending = await atCarrier();
    await kit.port.byHand(kit.a(), order.fulfilmentId, 'Delivered');
    const unheard = await atCarrier();
    await kit.consume(order);
    const heard = await atCarrier();
    expect(await dispatching.orderRowOf(order)).toMatchObject({ status: 'Confirmed' });
    await kit.port.undispatch(kit.a(), { ...order, actor: { actorKind: 'staff' } });

    const both = [2, 1_800n, 0];
    expect([pending, unheard, heard, await atCarrier()]).toEqual([both, both, both, NOTHING]);
  });

  it('counts units without a price apart', async () => {
    const start = await kit.totalsOf();

    const { variantId, itemId } = await kit.counted('Without a price', { price: null });
    const { status, text } = await stock.adjust(itemId, { delta: -2, reason: 'damaged' });

    expect(status, text).toBe(200);
    expect(changeOf(start, await kit.totalsOf())).toEqual({
      onShelf: [3, 0n, 3],
      sellable: [3, 0n, 3],
      atCarrier: NOTHING,
      damaged: [2, 0n, 2],
    });
    await kit.expectBooksToAgree(variantId);
  });

  it.each([
    ['with a parcel is at its carrier', true, [1, 900n, 0]],
    ['without one is at no carrier', false, NOTHING],
  ] as const)('a unit missing from a return %s', async (_case, hasParcel, atCarrier) => {
    const { variantId } = await kit.counted(`Missing, ${String(hasParcel)}`);
    const order = await kit.ordered(variantId, 3);
    const parcelId = await kit.handed(order);
    await kit.consume(order);
    await kit.hear(parcelId, 'delivered');
    const delivered = await kit.totalsOf();

    await aReturnOf(order, hasParcel ? parcelId : null, hasParcel ? '901' : '902');

    expect(changeOf(delivered, await kit.totalsOf()).atCarrier).toEqual(atCarrier);
    expect(await kit.costsOf(order)).toMatchObject([
      { dispatchedQty: 3, restockedQty: 1, damagedQty: 1, unitCost: 900 },
    ]);
  });

  it("answers the stores asked for, and nothing of another business's", async () => {
    const [first, second] = kit.a().stores;
    const whole = await kit.totalsOf();

    expect(await kit.totalsOf(kit.a(), [first.id])).toEqual(whole);
    const none = { units: 0, value: 0n, unitsWithoutPrice: 0 };
    const empty = { onShelf: none, sellable: none, atCarrier: none, damaged: none };
    expect(await kit.totalsOf(kit.a(), [second.id])).toEqual(empty);
    expect(await kit.totalsOf(kit.a(), [])).toEqual(empty);
    expect(await kit.totalsOf(kit.b())).toEqual(empty);
    expect(await kit.totalsOf(kit.b(), [first.id])).toEqual(empty);
  });
});

describe('two businesses', { timeout: TEST_TIMEOUT_MS }, () => {
  const stockOf = async ({ businessId }: BusinessFixture) => ({
    moves: await kit.sql('SELECT * FROM goods_move WHERE "businessId" = $1 ORDER BY "movementId"', [businessId]),
    out: await kit.sql('SELECT * FROM goods_out WHERE "businessId" = $1 ORDER BY id', [businessId]),
    journal: await kit.sql('SELECT * FROM inventory_movement WHERE "businessId" = $1 ORDER BY id', [businessId]),
  });

  it('an event acts for its own business only, whatever order it names', async () => {
    const { variantId } = await kit.counted('Of business A');
    const order = await kit.ordered(variantId);
    await kit.handed(order);
    const before = [await stockOf(kit.a()), await stockOf(kit.b())];

    await expect(kit.consume(order, kit.b())).rejects.toMatchObject({ code: ORDER_NOT_FOUND_CODE });

    expect([await stockOf(kit.a()), await stockOf(kit.b())]).toEqual(before);
    expect(await kit.costsOf(order, kit.b())).toEqual([]);
  });

  it("a sale of B's order is recorded in B's scope and changes nothing of A's", async () => {
    const before = await stockOf(kit.a());
    const store = kit.storeOf(kit.b());
    const order = await kit.ordered(orders.variantOf(store), 1, kit.b());

    const fulfilmentId = await kit.port.opened(kit.b(), order);
    await kit.port.ship(kit.b(), { ...order, fulfilmentId });
    await kit.consume(order, kit.b());

    expect((await stockOf(kit.b())).moves).toMatchObject([
      { businessId: kit.b().businessId, storeId: store.id, codOrderId: order.codOrderId, units: 1 },
    ]);
    expect(await stockOf(kit.a())).toEqual(before);
  });
});

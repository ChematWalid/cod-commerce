import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { goodsCostSql } from '../../index';
import { missingUnitsKit } from './missing-units-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';

const suite = orderStockSuite(885);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const returns = returnStockKit(suite, dispatching, goods);
const kit = { ...goods, ...returns, ...missingUnitsKit(dispatching, goods, returns) };
const { stock } = kit;

const SQL = goodsCostSql({ business: '$1', from: '$2', before: '$3' });
const MONTH_MS = 30 * 86_400_000;
const BY_STAFF = { source: 'staff', actorId: 1 } as const;
const PRICE = 900;

describe('what the goods of real orders cost', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(kit.a()));

  const costOf = async ({ codOrderId }: ConfirmedOrder, business = kit.a()): Promise<[string, number][]> => {
    const range = [new Date(Date.now() - MONTH_MS), new Date(Date.now() + MONTH_MS)];
    const rows = await kit.sql<{ codOrderId: string; line: string; amount: string }>(SQL, [
      business.businessId,
      ...range,
    ]);
    return rows.filter((row) => row.codOrderId === codOrderId).map(({ line, amount }) => [line, Number(amount)]);
  };
  const delivered = async (title: string, quantity: number) => {
    const { variantId, itemId } = await kit.counted(title);
    const { order, parcelId } = await kit.sentAndHeard(variantId, quantity);
    await kit.hear(parcelId, 'delivered', BY_STAFF);
    return { variantId, itemId, order, parcelId };
  };
  const cancelledWhileSent = async (variantId: string) => {
    const order = await kit.ordered(variantId, 2);
    const { parcelId } = await kit.takenOver(kit.cancelOrder, order);
    await kit.consume(order);
    return { order, parcelId };
  };
  const lost = async (order: ConfirmedOrder, parcelId: string): Promise<void> => {
    await kit.markLost(parcelId);
    await kit.consume(order);
  };
  const endIdOf = async (order: ConfirmedOrder) => String((await dispatching.orderRowOf(order))['endId']);

  it('is the price they left with, the same as the costs reader tells, for their own business', async () => {
    const { itemId, order } = await delivered('Sold before the price rose', 2);

    await stock.edit(itemId, { price: 1_500 });

    expect(await costOf(order)).toEqual([['goods-cost', -2 * PRICE]]);
    expect(await kit.costsOf(order)).toMatchObject([
      { dispatchedQty: 2, unitCost: PRICE, lostQty: 0, lostEndId: null },
    ]);
    expect(await costOf(order, kit.b())).toEqual([]);
  });

  it('is given back by goods back on the shelf, and nothing is left of it when the delivery never was', async () => {
    const { order } = await delivered('Sold and brought back', 3);
    const returnId = await kit.cameBack(order, 2, { arrived: 2, damaged: 1 });
    const withReturn = await costOf(order);

    await kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });

    expect(withReturn).toEqual([
      ['goods-cost', -3 * PRICE],
      ['goods-cost', PRICE],
    ]);
    expect(await costOf(order)).toEqual([]);
  });

  it('of unsold units is a loss once they are written off, and none when they are found', async () => {
    const { id, order } = await kit.missingAfter('Missing, written off, found');
    const missing = await costOf(order);

    await kit.settled(id, { outcome: 'written-off', quantity: 2 });
    const writtenOff = await costOf(order);
    await kit.settled(id, { from: 'written-off', quantity: 2 });

    expect([missing, writtenOff]).toEqual([[], [['goods-lost', -2 * PRICE]]]);
    expect(await costOf(order)).toEqual([]);
  });

  it('of a lost parcel is a loss until it is found, and then what the buyer kept', async () => {
    const { variantId } = await kit.counted('Lost, then delivered');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 3);
    await lost(order, parcelId);
    const whileLost = await costOf(order);

    await kit.correctEnd(order, 'on_the_way');
    await kit.consume(order);
    const found = [await costOf(order), await kit.costsOf(order)];
    await kit.hear(parcelId, 'delivered', BY_STAFF);

    expect(whileLost).toEqual([['goods-lost', -3 * PRICE]]);
    expect(found).toEqual([[], [expect.objectContaining({ lostQty: 0, lostEndId: null })]]);
    expect(await costOf(order)).toEqual([['goods-cost', -3 * PRICE]]);
  });

  it('of a parcel lost after its order was cancelled is a loss, in profit as for the compensation (issue 854)', async () => {
    const { variantId } = await kit.counted('Cancelled, then lost');
    const { order, parcelId } = await cancelledWhileSent(variantId);
    const cancelled = await costOf(order);

    await lost(order, parcelId);

    expect(cancelled).toEqual([]);
    expect(await kit.costsOf(order, kit.b())).toEqual([]);
    expect(await costOf(order)).toEqual([['goods-lost', -1_800]]);
    expect(await kit.costsOf(order)).toMatchObject([
      { variantId, dispatchedQty: 0, lostQty: 2, lostEndId: await endIdOf(order), unitCost: PRICE },
    ]);
  });

  it('of goods a buyer kept though their order was cancelled on the way is the price they left with', async () => {
    const { variantId } = await kit.counted('Cancelled, then delivered');
    const { order, parcelId } = await cancelledWhileSent(variantId);

    await kit.hear(parcelId, 'delivered', BY_STAFF);

    expect(await costOf(order)).toEqual([['goods-cost', -2 * PRICE]]);
  });

  it('of a lost parcel whose goods are on no record is unknown, in profit as for the compensation', async () => {
    const { variantId } = await kit.counted('Lost without a record');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await lost(order, parcelId);
    await kit.sql('DELETE FROM goods_move WHERE "codOrderId" = $1', [order.codOrderId]);
    await kit.sql('DELETE FROM goods_out WHERE "codOrderId" = $1', [order.codOrderId]);

    expect(await costOf(order)).toEqual([['goods-lost', 0]]);
    expect(await kit.costsOf(order)).toMatchObject([{ variantId, lostQty: 2, unitCost: null }]);
  });

  it('is the same when the shelf was counted again before the parcel was lost', async () => {
    const { variantId, itemId } = await kit.counted('Cancelled, counted, then lost');
    const { order, parcelId } = await cancelledWhileSent(variantId);
    const counted = await stock.adjust(itemId, { delta: -2, reason: 'stock_count' });
    expect(counted.status, counted.text).toBe(200);

    await lost(order, parcelId);

    expect(await costOf(order)).toEqual([['goods-lost', -1_800]]);
    expect(await kit.costsOf(order)).toMatchObject([{ lostQty: 2, unitCost: PRICE }]);
  });

  it('of a product that is not counted is known once its price is filled in', async () => {
    const variantId = await kit.aProduct('Not counted, cancelled, then lost');
    const { order, parcelId } = await cancelledWhileSent(variantId);
    await lost(order, parcelId);
    const unknown = [await costOf(order), await kit.costsOf(order)];

    const filled = await stock.fillCosts({ variantId, unitCost: 700, seen: 1 });

    expect(filled.status, filled.text).toBe(204);
    expect(unknown).toEqual([[['goods-lost', 0]], [expect.objectContaining({ lostQty: 2, unitCost: null })]]);
    expect(await costOf(order)).toEqual([['goods-lost', -1_400]]);
    expect(await kit.costsOf(order)).toMatchObject([{ variantId, lostQty: 2, isCounted: false, unitCost: 700 }]);
  });
});

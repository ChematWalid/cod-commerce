import { StockRowLocks } from '@cod/plugin-order-intake';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { COUNTING_QUEUE, untilOneWaitsOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import { packLine } from '../../../order-intake/tests/integration/pack-goods-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { codeOf, missingUnitsKit } from './missing-units-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { sentByHandKit } from './sent-by-hand-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(889);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const returns = returnStockKit(suite, dispatching, goods);
const kit = { ...goods, ...returns, ...missingUnitsKit(dispatching, goods, returns), ...sentByHandKit(suite) };
const packs = packStockKit(suite, orders, goods);
const { stock } = kit;
const reads = stockReadsKit(dispatching);

const PRICE = 700;

describe('completing past orders without a buy price', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(kit.a()));

  const missingOf = async (variantId: string) =>
    (await reads.missingCosts({ limit: '100' })).items.find((item) => item.variantId === variantId);
  const fill = (variantId: string, seen: number, key?: string): Promise<RestAnswer> =>
    stock.fillCosts({ variantId, unitCost: PRICE, seen }, key);
  const filled = async (variantId: string, seen: number): Promise<void> => {
    const answer = await fill(variantId, seen);
    expect(answer.status, answer.text).toBe(204);
  };
  const withoutPrice = (title: string) => kit.counted(title, { price: null });
  const pricesOf = async (order: ConfirmedOrder) => ({
    moves: (await kit.movesOf(order)).map(({ unitCost }) => unitCost),
    out: (await kit.goodsOutOf(order))?.['unitCost'],
  });
  const FILLED = { moves: [PRICE], out: PRICE };

  it('keeps the price when the stock of the order is worked out again, and moves no unit', async () => {
    const { variantId } = await withoutPrice('Priced late');
    const { order } = await kit.sentAndHeard(variantId, 2);
    const stateOf = async () => ({ level: await kit.levelOf(variantId), history: await kit.historyOf(order) });
    const [before, totals] = [await stateOf(), await kit.totalsOf()];

    await filled(variantId, 1);
    const after = await kit.totalsOf();
    await kit.consume(order);

    expect(await pricesOf(order)).toEqual(FILLED);
    expect(await stateOf()).toEqual(before);
    expect({ ...after, atCarrier: null }).toEqual({ ...totals, atCarrier: null });
    expect(after.atCarrier).toEqual({
      units: totals.atCarrier.units,
      value: totals.atCarrier.value + 1_400n,
      unitsWithoutPrice: totals.atCarrier.unitsWithoutPrice - 2,
    });
    const [move] = await kit.sql<{ costFilledAt: Date | null }>(
      'SELECT "costFilledAt" FROM goods_move WHERE "codOrderId" = $1',
      [order.codOrderId],
    );
    expect(move?.costFilledAt).toBeInstanceOf(Date);
    await kit.expectBooksToAgree(variantId);
  });

  it('gives units missing from a return their value', async () => {
    const { variantId } = await withoutPrice('Missing without a price');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 3);
    await kit.hear(parcelId, 'returned', { source: 'staff', actorId: 1 });
    await kit.cameBack(order, 3, { arrived: 1 });
    const missing = async () =>
      (await reads.missing({ limit: '100' })).items.find((item) => item.variantId === variantId);
    const before = await missing();

    await filled(variantId, 1);

    expect(before).toMatchObject({ units: 2, value: null });
    expect(await missing()).toMatchObject({ units: 2, value: '1400' });
  });

  it('fills what has no price and never changes a known one', async () => {
    const { variantId, itemId } = await withoutPrice('Priced between two orders');
    const { order: unpriced } = await kit.sentAndHeard(variantId, 1);
    await stock.edit(itemId, { price: 950 });
    const { order: priced } = await kit.sentAndHeard(variantId, 1);
    const listed = await missingOf(variantId);

    await filled(variantId, 1);

    expect(listed).toMatchObject({ orders: 1, units: 1, isCounted: true, price: 950 });
    expect(await pricesOf(unpriced)).toEqual(FILLED);
    expect(await pricesOf(priced)).toEqual({ moves: [950], out: 950 });
    expect(await missingOf(variantId)).toBeUndefined();
  });

  it('fills the orders of a product that is not counted, and adds nothing to the stock figures', async () => {
    const variantId = await kit.aProduct('Never counted');
    const [two, one] = [await kit.sentAndHeard(variantId, 2), await kit.sentAndHeard(variantId, 1)];
    const [listed, totals] = [await missingOf(variantId), await kit.totalsOf()];

    await filled(variantId, 2);

    expect(listed).toMatchObject({ orders: 2, units: 3, isCounted: false, price: null, title: 'Never counted' });
    expect([await pricesOf(two.order), await pricesOf(one.order)]).toEqual([FILLED, FILLED]);
    expect(await kit.totalsOf()).toEqual(totals);
  });

  it.each(['counted', 'uncounted'])(
    'gives the price that was filled to another unit of the same order, %s',
    async (kind) => {
      const title = `Sent in two parts, ${kind}`;
      const variantId = kind === 'counted' ? (await withoutPrice(title)).variantId : await kit.aProduct(title);
      const order = await kit.ordered(variantId, 2);
      await kit.oneUnitShippedByHand(order);
      await kit.consume(order);
      await filled(variantId, 1);

      await kit.oneUnitShippedByHand(order);
      await kit.consume(order);

      expect(await pricesOf(order)).toEqual({ moves: [PRICE, PRICE], out: PRICE });
      expect(await missingOf(variantId)).toBeUndefined();
    },
  );

  it('leaves out goods that never left, and lists those of a cancelled order once its parcel is lost', async () => {
    const { variantId } = await withoutPrice('Cancelled, then lost without a price');
    const order = await kit.ordered(variantId, 2);
    const { parcelId } = await kit.takenOver(kit.cancelOrder, order);
    await kit.consume(order);
    const cancelled = await missingOf(variantId);

    await kit.markLost(parcelId);
    await kit.consume(order);
    const lost = await missingOf(variantId);
    await filled(variantId, 1);

    expect([cancelled, lost]).toEqual([undefined, expect.objectContaining({ orders: 1, units: 2 })]);
    expect(await kit.goodsOutOf(order)).toMatchObject({ unitCost: PRICE });
  });

  it('lists the goods a buyer kept of an order that was cancelled while its parcel was on the way', async () => {
    const { variantId } = await withoutPrice('Cancelled, then delivered without a price');
    const order = await kit.ordered(variantId, 2);
    const { parcelId } = await kit.takenOver(kit.cancelOrder, order);
    await kit.consume(order);
    const onTheWay = await missingOf(variantId);

    await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1 });
    await kit.consume(order);
    const kept = await missingOf(variantId);
    await filled(variantId, 1);

    const shipments = await kit.sql(
      `SELECT sent.state FROM fulfillment sent JOIN parcel ON parcel."fulfilmentId" = sent.id WHERE parcel.id = $1`,
      [parcelId],
    );
    expect(shipments).toEqual([{ state: 'Cancelled' }]);
    expect([onTheWay, kept]).toEqual([undefined, expect.objectContaining({ orders: 1, units: 2 })]);
    expect(await kit.goodsOutOf(order)).toMatchObject({ unitCost: PRICE });
    expect(await missingOf(variantId)).toBeUndefined();
  });

  it('counts a lost parcel once when an earlier one of its order was taken back before it left', async () => {
    const { variantId } = await withoutPrice('Sent again, then lost');
    const order = await kit.ordered(variantId, 2);
    const first = await kit.handed(order);
    await kit.consume(order);
    await kit.undispatched(order, first);
    const second = await kit.handed(order);
    await kit.consume(order);
    await kit.markLost(second);
    await kit.consume(order);
    const lost = await missingOf(variantId);

    await filled(variantId, 1);

    expect(lost).toMatchObject({ orders: 1, units: 2 });
    const sales = (await kit.movesOf(order)).filter(({ units }) => units > 0);
    expect(sales.map(({ unitCost }) => unitCost)).toEqual([null, PRICE]);
  });

  it('leaves out a shipment that is still being prepared', async () => {
    const { variantId } = await withoutPrice('Not gone yet');
    const order = await kit.ordered(variantId, 1);
    await kit.oneUnitSentByHand(order);
    const waiting = await missingOf(variantId);

    await kit.moveFulfilment(order, 'Shipped');

    expect([waiting, await missingOf(variantId)]).toEqual([undefined, expect.objectContaining({ orders: 1 })]);
  });

  it('shows no price of a product once it is no longer counted', async () => {
    const { variantId, itemId } = await withoutPrice('Counting stopped');
    await kit.sentAndHeard(variantId, 1);
    await stock.edit(itemId, { price: 950 });
    const counted = await missingOf(variantId);

    const stopped = await stock.stop(itemId);

    expect(stopped.status, stopped.text).toBe(204);
    expect(counted).toMatchObject({ isCounted: true, price: 950 });
    expect(await missingOf(variantId)).toMatchObject({ isCounted: false, price: null });
  });

  it('refuses when another number of orders is open than the member saw', async () => {
    const { variantId } = await withoutPrice('Seen wrong');
    const { order } = await kit.sentAndHeard(variantId, 1);

    expect(codeOf(await fill(variantId, 2))).toEqual([409, 'inventory.order-costs-changed']);

    expect(await pricesOf(order)).toEqual({ moves: [null], out: null });
  });

  it('does it once for a request sent twice, and tells the activity no amount', async () => {
    const { variantId } = await withoutPrice('Sent twice');
    await kit.sentAndHeard(variantId, 1);
    const key = '3f0c1f0e-5f0d-4b7e-9a51-0d6f3c1f7a11';

    const answers = [await fill(variantId, 1, key), await fill(variantId, 1, key)];

    expect(answers.map(({ status }) => status)).toEqual([204, 204]);
    const entries = (await stock.activityOf(variantId)).filter(({ action }) => action.endsWith('order-costs.filled'));
    expect(entries).toHaveLength(1);
    expect(JSON.stringify(entries[0]?.diff)).not.toContain(String(PRICE));
  });

  it('refuses a key that was used for another price', async () => {
    const { variantId } = await withoutPrice('Same key, other price');
    const { order } = await kit.sentAndHeard(variantId, 1);
    const key = '3f0c1f0e-5f0d-4b7e-9a51-0d6f3c1f7a12';
    await fill(variantId, 1, key);

    const reused = await stock.fillCosts({ variantId, unitCost: 800, seen: 1 }, key);

    expect(codeOf(reused)).toEqual([422, 'inventory.idempotency-key-reused']);
    expect(await pricesOf(order)).toEqual(FILLED);
  });

  it('lists and fills the products inside a pack, never the pack', async () => {
    const [{ variantId: shirt }, { variantId: cap }] = [await withoutPrice('Packed shirt'), await withoutPrice('Cap')];
    const pack = await packs.packOf('Without prices', shirt, cap);
    const order = await packs.ordered([packLine(pack, [shirt, cap], 2)]);
    await kit.handed(order);
    await kit.consume(order);
    const listed = [await missingOf(shirt), await missingOf(cap), await missingOf(pack)];

    await filled(shirt, 1);

    expect(listed).toEqual([
      expect.objectContaining({ orders: 1, units: 2 }),
      expect.objectContaining({ orders: 1, units: 2 }),
      undefined,
    ]);
    expect(await packs.outOf(order)).toMatchObject([
      { variantId: shirt, unitCost: PRICE },
      { variantId: cap, unitCost: null },
    ]);
    expect(codeOf(await fill(pack, 1))).toEqual([404, 'inventory.order-costs-not-found']);
  });

  it.each(['counted', 'uncounted'])(
    'waits for a stock update of the order that read the empty price, %s',
    async (kind) => {
      const title = `Filled during an update, ${kind}`;
      const variantId = kind === 'counted' ? (await withoutPrice(title)).variantId : await kit.aProduct(title);
      const { order } = await kit.sent(variantId, 1);
      const locks = suite.app.get(StockRowLocks);
      const lockForOrder = locks.lockForOrder.bind(locks);
      const filling: Promise<RestAnswer>[] = [];
      vi.spyOn(locks, 'lockForOrder').mockImplementationOnce(async (...units) => {
        const locked = await lockForOrder(...units);
        filling.push(fill(variantId, 1));
        await untilOneWaitsOnALock(suite.app, COUNTING_QUEUE);
        return locked;
      });

      await kit.consume(order);

      expect((await Promise.all(filling)).map(({ status }) => status)).toEqual([204]);
      expect(await pricesOf(order)).toEqual(FILLED);
    },
  );
});

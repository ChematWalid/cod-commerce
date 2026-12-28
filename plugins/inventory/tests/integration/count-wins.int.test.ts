import { TRACKING_ROUTES, type TrackingDetail } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { pathOf, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(967);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const stock = stockApiKit(dispatching);
const ON_THE_WAY = { to: 'on_the_way' } as const;

describe('stock counted after what a correction undoes', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(kit.a()));

  const countsOf = async (variantId: string) =>
    (await kit.sql('SELECT "shelfCounts", "damagedCounts" FROM inventory_item WHERE "variantId" = $1', [variantId]))[0];
  const returned = async (name: string) => {
    const item = await kit.counted(name);
    const { order, parcelId } = await kit.sentAndHeard(item.variantId, 4);
    await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1 });
    const returnId = await kit.cameBack(order, 4, { arrived: 3, damaged: 1 });
    await kit.hearReturns(order);
    return { ...item, order, parcelId, returnId };
  };
  const ask = async (order: ConfirmedOrder) => {
    const { endId } = await dispatching.orderRowOf(order);
    const path = pathOf(TRACKING_ROUTES.correctEnd, order.codOrderId);
    return dispatching.api().rest('POST', path, { endId: String(endId), ...ON_THE_WAY });
  };
  const seenOf = async ({ codOrderId }: ConfirmedOrder): Promise<TrackingDetail> =>
    (await dispatching.api().rest('GET', pathOf(TRACKING_ROUTES.parcel, codOrderId))).body as unknown as TrackingDetail;

  it('takes a count that agrees as a count, without a movement', async () => {
    const { variantId, itemId } = await kit.counted('Agrees');
    const before = [await stock.journalOf(variantId), await countsOf(variantId)];

    const answers = [
      await stock.adjust(itemId, { delta: 0, reason: 'stock_count' }),
      await stock.adjust(itemId, { delta: 0, reason: 'correction' }),
    ];

    expect(answers.map(({ status }) => status)).toEqual([200, 200]);
    expect(before[1]).toEqual({ shelfCounts: 0, damagedCounts: 0 });
    expect([await stock.journalOf(variantId), await countsOf(variantId)]).toEqual([
      before[0],
      { shelfCounts: 2, damagedCounts: 0 },
    ]);
  });

  it('stays as counted when a return is reversed, is named before and is told afterwards', async () => {
    const { variantId, itemId, order, returnId } = await returned('Counted after the return');
    await stock.adjust(itemId, { delta: 0, reason: 'stock_count' });
    const counted = await kit.levelOf(variantId);

    const refused = await ask(order);
    await kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });
    await kit.hearReversals(order);

    const left = [{ name: 'Counted after the return', bucket: 'shelf' }];
    expect(refused.body['returns']).toMatchObject([{ id: returnId, countedSince: left }]);
    expect(await kit.levelOf(variantId)).toEqual(counted);
    expect(await kit.damagedOf(variantId)).toBe(0);
    expect(await kit.returnMovesOf(order)).toEqual(expect.arrayContaining([['return_reversed', 'none', 0]]));
    expect((await seenOf(order)).corrections).toMatchObject([{ from: 'delivered', countedSince: left }]);
    await kit.expectBooksToAgree(variantId);
  });

  it('takes back units moved from damaged to a shelf that was counted before, and leaves them once it is again', async () => {
    const mended = await returned('Mended after the count');
    const recounted = await returned('Counted after the mending');
    for (const { itemId } of [mended, recounted]) {
      await stock.adjust(itemId, { delta: 0, reason: 'stock_count' });
      await stock.adjust(itemId, { delta: 1, reason: 'damaged' });
    }
    await stock.adjust(recounted.itemId, { delta: 0, reason: 'stock_count' });
    const levelsOf = async () => [
      (await kit.levelOf(mended.variantId)).onHand,
      (await kit.levelOf(recounted.variantId)).onHand,
    ];
    const [ofMended = 0, ofRecounted = 0] = await levelsOf();

    for (const { order, returnId } of [mended, recounted]) {
      await kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });
      await kit.hearReversals(order);
    }

    expect(await levelsOf()).toEqual([ofMended - 1, ofRecounted]);
    await kit.expectBooksToAgree(mended.variantId);
    await kit.expectBooksToAgree(recounted.variantId);
  });

  it.each([
    ['in turn', [0, 1]],
    ['the last one first', [1, 0]],
  ] as const)(
    'takes the units mended since the count off once when two returns are reversed %s',
    async (name, turns) => {
      const { variantId, itemId } = await kit.counted(`Reversed twice, ${name}`);
      const sent = [await kit.sentAndHeard(variantId, 2), await kit.sentAndHeard(variantId, 2)];
      const back: { order: ConfirmedOrder; returnId: string }[] = [];
      for (const { order, parcelId } of sent) {
        await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1 });
        back.push({ order, returnId: await kit.cameBack(order, 2, { arrived: 2, damaged: 2 }) });
        await kit.hearReturns(order);
      }
      await stock.asOwnerOf(kit.a());
      await stock.adjust(itemId, { delta: 2, reason: 'damaged' });
      await stock.adjust(itemId, { delta: 0, reason: 'stock_count' });
      await stock.adjust(itemId, { delta: 2, reason: 'damaged' });
      const { onHand } = await kit.levelOf(variantId);

      const told: unknown[] = [];
      for (const { order, returnId } of turns.flatMap((turn) => back[turn] ?? [])) {
        await kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });
        await kit.hearReversals(order);
        await kit.hearReversals(order);
        told.push((await seenOf(order)).corrections[0]?.countedSince);
      }

      expect([(await kit.levelOf(variantId)).onHand, await kit.damagedOf(variantId)]).toEqual([onHand - 2, 0]);
      expect(told).toEqual([[], [{ name: `Reversed twice, ${name}`, bucket: 'shelf' }]]);
      await kit.expectBooksToAgree(variantId);
    },
  );

  it('leaves damaged units alone after counting stopped and started again', async () => {
    const { variantId, itemId, order, returnId } = await returned('Stopped and started');
    await stock.stop(itemId);
    await stock.counted({ variantId, quantity: 7 });

    await kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });
    await kit.hearReversals(order);

    expect([(await kit.levelOf(variantId)).onHand, await kit.damagedOf(variantId)]).toEqual([7, 0]);
  });

  it('stays as counted when a loss that took units off it is corrected', async () => {
    const { variantId, itemId } = await kit.counted('Counted after the loss');
    const order = await kit.ordered(variantId, 2);
    const { parcelId } = await kit.takenOver(kit.cancelOrder, order);
    await kit.consume(order);
    await kit.markLost(parcelId);
    await kit.consume(order);
    await stock.asOwnerOf(kit.a());
    await stock.adjust(itemId, { delta: 1, reason: 'stock_count' });
    const seen = await seenOf(order);

    await kit.correctEnd(order, 'on_the_way');
    await kit.consume(order);
    await kit.consume(order);

    expect(seen.end?.countedSince).toEqual([{ name: 'Counted after the loss', bucket: 'shelf' }]);
    expect((await kit.levelOf(variantId)).onHand).toBe(4);
    const history = await kit.historyOf(order);
    expect(history.filter(({ reason }) => reason === 'parcel_lost_reversed')).toMatchObject([
      { direction: 'none', quantity: 0 },
    ]);
    await kit.expectBooksToAgree(variantId);
  });

  it('pairs the loss at the carrier with its correction though counting stopped in between', async () => {
    const { variantId, itemId } = await kit.counted('Stopped before the correction');
    const start = await kit.atCarrier();
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.markLost(parcelId);
    await kit.consume(order);
    await stock.asOwnerOf(kit.a());
    await stock.stop(itemId);

    await kit.correctEnd(order, 'on_the_way');
    await kit.consume(order);

    expect((await kit.historyOf(order)).map(({ reason, quantity }) => [reason, quantity])).toEqual([
      ['order_dispatched', 2],
      ['parcel_lost', 2],
      ['parcel_lost_reversed', 2],
    ]);
    expect(await kit.atCarrier()).toBe(start + 2);
  });

  it("never raises business B's counters or names its stock", async () => {
    const { variantId, order } = await returned('Counted by A');
    const ofB = () => kit.sql('SELECT * FROM inventory_item WHERE "businessId" = $1 ORDER BY id', [kit.b().businessId]);
    const before = await ofB();
    const { id } = (
      await kit.sql<{ id: string }>('SELECT id FROM inventory_item WHERE "variantId" = $1', [variantId])
    )[0] ?? { id: '' };
    await stock.asOwnerOf(kit.b());

    const [foreignCount, foreignAsk] = [await stock.adjust(id, { delta: 0, reason: 'stock_count' }), await ask(order)];
    await stock.asOwnerOf(kit.a());

    expect([foreignCount.status, foreignAsk.status]).toEqual([404, 404]);
    expect(await countsOf(variantId)).toEqual({ shelfCounts: 0, damagedCounts: 0 });
    expect(await ofB()).toEqual(before);
  });
});

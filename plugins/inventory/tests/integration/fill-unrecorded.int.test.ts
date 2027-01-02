import { BUSINESS_TIME_ZONE, dayOf } from '@cod/shared';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { StockRowLocks } from '@cod/plugin-order-intake';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { untilSessionsWaitOnALock } from '../../../order-intake/tests/integration/deadlock-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { goodsCostSql } from '../../index';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(872);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const packs = packStockKit(suite, orders, goods);
const stock = stockApiKit(dispatching);
const reads = stockReadsKit(dispatching);

const COST_SQL = goodsCostSql({ business: '$1', from: '$2', before: '$3' });
const BY_STAFF = { source: 'staff', actorId: 1 } as const;
const PRICE = 900;
const ANY_STATEMENT = '';

describe('filling in the price of goods that left before the stock books', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(kit.a()));

  const forgotten = async ({ codOrderId }: ConfirmedOrder): Promise<void> => {
    for (const table of ['goods_move', 'goods_out'])
      await kit.sql(`DELETE FROM ${table} WHERE "codOrderId" = $1`, [codOrderId]);
  };
  const handedBefore = async (order: ConfirmedOrder) => {
    const parcelId = await kit.handed(order);
    await kit.consume(order);
    await forgotten(order);
    return { order, parcelId };
  };
  const sentBefore = async (title: string) => {
    const { variantId } = await kit.counted(title);
    return { variantId, ...(await handedBefore(await kit.ordered(variantId, 2))) };
  };
  const twoProductsSentBefore = async (title: string) => {
    const [first, second] = [await kit.counted(`${title}, first`), await kit.counted(`${title}, second`)];
    const lines = [first, second].map(({ variantId }) => ({ variantId, quantity: 1 }));
    return { first: first.variantId, second: second.variantId, ...(await handedBefore(await packs.ordered(lines))) };
  };
  const correctedToLost = async (order: ConfirmedOrder, parcelId: string, returnId: string): Promise<void> => {
    await kit.sql(`UPDATE parcel SET "lastReportedAt" = now() - interval '60 days' WHERE id = $1`, [parcelId]);
    const lostAt = dayOf(new Date(), BUSINESS_TIME_ZONE);
    await kit.correctEnd(order, 'lost', { reason: 'It never arrived', lostAt, reverseReturnIds: [returnId] });
    await kit.consume(order);
  };
  const costOf = async ({ codOrderId }: ConfirmedOrder) =>
    (
      await kit.sql<{ amount: string; isUnknown: boolean }>(
        `SELECT amount, "isUnknown" FROM (${COST_SQL}) cost WHERE "codOrderId" = $4 ORDER BY amount`,
        [kit.a().businessId, '-infinity', 'infinity', codOrderId],
      )
    ).map(({ amount, isUnknown }) => [Number(amount), isUnknown]);
  const listed = async (variantId: string) =>
    (await reads.missingCosts({ limit: '100' })).items.find((item) => item.variantId === variantId);
  const fill = (variantId: string, unitCost = PRICE): Promise<RestAnswer> =>
    stock.fillCosts({ variantId, unitCost, seen: 1 });
  const filled = async (variantId: string, unitCost?: number): Promise<void> => {
    const answer = await fill(variantId, unitCost);
    expect(answer.status, answer.text).toBe(204);
  };

  it('makes a lost parcel the loss it was', async () => {
    const { variantId, order, parcelId } = await sentBefore('Lost long ago');
    await kit.markLost(parcelId);
    await kit.consume(order);
    const before = [await costOf(order), await listed(variantId)];

    await filled(variantId);

    expect(before).toEqual([[[0, true]], expect.objectContaining({ orders: 1, units: 2, missing: 1 })]);
    expect(await costOf(order)).toEqual([[-2 * PRICE, false]]);
    expect(await listed(variantId)).toBeUndefined();
  });

  it('counts both units of an order that came back, and was then corrected to lost', async () => {
    const { variantId, order, parcelId } = await sentBefore('Came back, then lost after all');
    await kit.hear(parcelId, 'returned', BY_STAFF);
    const returnId = await kit.cameBack(order, 2, { arrived: 2 });
    await correctedToLost(order, parcelId, returnId);
    const before = [await costOf(order), await listed(variantId)];

    await filled(variantId);

    expect(before).toEqual([[[0, true]], expect.objectContaining({ orders: 1, units: 2 })]);
    expect(await costOf(order)).toEqual([[-2 * PRICE, false]]);
    expect(await listed(variantId)).toBeUndefined();
  });

  it('keeps a price filled in before the goods came back and the order was corrected to lost', async () => {
    const { variantId, order, parcelId } = await sentBefore('Filled, came back, then lost');
    await kit.hear(parcelId, 'delivered', BY_STAFF);
    await filled(variantId);
    const delivered = await costOf(order);
    const returnId = await kit.cameBack(order, 2, { arrived: 2 });
    await correctedToLost(order, parcelId, returnId);

    expect(delivered).toEqual([[-2 * PRICE, false]]);
    expect(await costOf(order)).toEqual([[-2 * PRICE, false]]);
    expect(await listed(variantId)).toBeUndefined();
  });

  it('prices the unit that came back damaged of an order nobody took', async () => {
    const { variantId, order, parcelId } = await sentBefore('Came back damaged');
    await kit.hear(parcelId, 'returned', BY_STAFF);
    const onItsWayBack = await listed(variantId);
    await kit.cameBack(order, 2, { arrived: 2, damaged: 1 });
    const before = [await costOf(order), await listed(variantId)];

    await filled(variantId);

    expect(onItsWayBack).toBeUndefined();
    expect(before).toEqual([[[0, true]], expect.objectContaining({ orders: 1 })]);
    expect(await costOf(order)).toEqual([[-PRICE, false]]);
  });

  it.each(['delivered', 'lost'] as const)('asks for each product of an order that was %s', async (end) => {
    const { first, second, order, parcelId } = await twoProductsSentBefore(`Two products, ${end}`);
    if (end === 'lost') await kit.markLost(parcelId);
    else await kit.hear(parcelId, end, BY_STAFF);
    await kit.consume(order);

    await filled(first);
    const halfway = [await costOf(order), await listed(first), await listed(second)];
    await filled(second, 400);

    expect(halfway).toEqual([
      [
        [-PRICE, false],
        [0, true],
      ],
      undefined,
      expect.objectContaining({ orders: 1, units: 1, missing: 1 }),
    ]);
    expect(await costOf(order)).toEqual([
      [-PRICE, false],
      [-400, false],
    ]);
  });

  it('takes the prices of two members for two products of one order at the same moment', async () => {
    const { first, second, order, parcelId } = await twoProductsSentBefore('Filled by two');
    await kit.markLost(parcelId);
    await kit.consume(order);

    const answers = await kit.whileHeld('SELECT 1 FROM cod_order WHERE id = $1 FOR UPDATE', order.codOrderId, [
      () => fill(first),
      () => fill(second, 400),
    ]);

    expect(answers).toMatchObject([{ value: { status: 204 } }, { value: { status: 204 } }]);
    expect(await costOf(order)).toEqual([
      [-PRICE, false],
      [-400, false],
    ]);
  });

  it.each(['first', 'second'] as const)(
    'lets a return be processed while the price of its %s product is filled in',
    async (which) => {
      const sent = await twoProductsSentBefore(`Returned and filled at once, ${which}`);
      const { order, parcelId } = sent;
      await kit.hear(parcelId, 'delivered', BY_STAFF);
      const returnId = await kit.opened(order, 1);
      const locks = suite.app.get(StockRowLocks);
      const lockForOrder = locks.lockForOrder.bind(locks);
      const filling: Promise<RestAnswer>[] = [];
      vi.spyOn(locks, 'lockForOrder').mockImplementationOnce(async (...units) => {
        filling.push(fill(sent[which]));
        await untilSessionsWaitOnALock(suite.app, ANY_STATEMENT, 1);
        return lockForOrder(...units);
      });

      await kit.process(order, returnId, { arrived: 1, damaged: 1 });

      expect((await Promise.all(filling)).map(({ status }) => status)).toEqual([204]);
      expect(await costOf(order)).toEqual([
        [-PRICE, false],
        [0, true],
      ]);
      expect(await listed(sent[which])).toBeUndefined();
    },
  );
});

import { BUSINESS_TIME_ZONE, dayOf } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { stockChangesSql, stockLostSql } from '../../index';
import { codeOf } from './missing-units-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packagingKit } from './packaging-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(870);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const stock = stockApiKit(dispatching);
const reads = stockReadsKit(dispatching);
const { boxFor, costsOf } = packagingKit(goods, stock);

const PARAMETERS = { business: '$1', from: '$2', before: '$3' };
const EVER = ['-infinity', 'infinity'] as const;
const BY_STAFF = { source: 'staff', actorId: 1 } as const;
const PRICE = 900;

describe('filling in the price of what was lost without one', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(kit.a()));

  const expectFilled = (answer: RestAnswer) => {
    expect(answer.status, answer.text).toBe(204);
  };
  const withoutPrice = (title: string) => kit.counted(title, { price: null });
  const boxWithoutPrice = (variantIds: string[] = []) => boxFor(variantIds, { price: undefined });
  const gone = async (itemId: string, delta: number, reason = 'theft_or_loss') => {
    const answer = await stock.adjust(itemId, { delta, reason });
    expect(answer.status, answer.text).toBe(200);
  };
  const boxGone = async (box: string, delta: number, reason = 'theft_or_loss') => {
    expectFilled(await stock.adjustPackaging(box, { delta, reason }));
  };
  const listed = async (variantId: string) =>
    (await reads.missingCosts({ limit: '100' })).items.find((item) => item.variantId === variantId);
  const listedBox = async (box: string) =>
    (await reads.missingCosts({ limit: '100' })).packagings.find(({ packagingId }) => packagingId === box);
  const lostOf = async (column: 'variantId' | 'packagingId', id: string) => {
    const rows = await kit.sql<{ amount: string; isUnknown: boolean }>(
      `SELECT lost.amount, lost."isUnknown" FROM (${stockLostSql(PARAMETERS)}) lost
       WHERE lost."${column === 'variantId' ? 'productId' : 'packagingId'}" = ${
         column === 'variantId' ? '(SELECT "productId" FROM product_variant WHERE id = $4)' : '$4'
       } ORDER BY lost.amount`,
      [kit.a().businessId, ...EVER, id],
    );
    return rows.map(({ amount, isUnknown }) => [Number(amount), isUnknown]);
  };
  const pricesOf = (column: 'variantId' | 'packagingId', id: string) =>
    kit.sql<{ unitCost: number | null; costFilledAt: Date | null }>(
      `SELECT "unitCost", "costFilledAt" FROM inventory_movement
       WHERE "${column}" = $1 AND reason = 'theft_or_loss' ORDER BY "recordedAt", id`,
      [id],
    );

  it('makes 3 stolen units the loss they were, and keeps when it was told', async () => {
    const { variantId, itemId } = await withoutPrice('Three stolen');
    await gone(itemId, -3);
    const before = [await lostOf('variantId', variantId), await listed(variantId)];

    expectFilled(await stock.fillCosts({ variantId, unitCost: PRICE, seen: 1 }));

    expect(before).toEqual([
      [[0, true]],
      expect.objectContaining({ orders: 0, units: 0, lostUnits: 3, missing: 1, mayFill: true }),
    ]);
    expect(await lostOf('variantId', variantId)).toEqual([[-2_700, false]]);
    expect(await pricesOf('variantId', variantId)).toEqual([
      { unitCost: PRICE, costFilledAt: expect.any(Date) as Date },
    ]);
    expect(await listed(variantId)).toBeUndefined();
  });

  it.each(['damaged', 'promotion_or_gift'])('reaches units gone as %s, less those put back', async (reason) => {
    const { variantId, itemId } = await withoutPrice(`Gone as ${reason}`);
    await gone(itemId, -3, reason);
    await gone(itemId, 1, reason);
    const seen = await listed(variantId);

    expectFilled(await stock.fillCosts({ variantId, unitCost: PRICE, seen: 2 }));

    expect(seen).toMatchObject({ lostUnits: 2, missing: 2 });
    expect(await lostOf('variantId', variantId)).toEqual([
      [-2_700, false],
      [900, false],
    ]);
  });

  it('never changes a price that was known, of units lost after the product was bought again', async () => {
    const { variantId, itemId } = await withoutPrice('Bought again later');
    await gone(itemId, -1);
    const bought = await stock.add(itemId, { quantity: 5, price: 950 });
    await gone(itemId, -1);
    const seen = await listed(variantId);

    expectFilled(await stock.fillCosts({ variantId, unitCost: 700, seen: 1 }));

    expect(bought.status, bought.text).toBe(200);
    expect(seen).toMatchObject({ lostUnits: 1, missing: 1 });
    expect(await lostOf('variantId', variantId)).toEqual([
      [-950, false],
      [-700, false],
    ]);
    expect((await pricesOf('variantId', variantId)).map(({ costFilledAt }) => costFilledAt === null)).toEqual([
      false,
      true,
    ]);
  });

  it('takes 0 for what cost nothing, which is then known', async () => {
    const { variantId, itemId } = await withoutPrice('Was a gift');
    await gone(itemId, -2);

    expectFilled(await stock.fillCosts({ variantId, unitCost: 0, seen: 1 }));

    expect(await lostOf('variantId', variantId)).toEqual([[0, false]]);
    expect(await listed(variantId)).toBeUndefined();
  });

  it('fills past orders and the shelf at once, and refuses who saw only one of them', async () => {
    const { variantId, itemId } = await withoutPrice('Sold and stolen');
    const { order } = await kit.sentAndHeard(variantId, 1);
    const seen = await listed(variantId);
    await gone(itemId, -1);

    const early = await stock.fillCosts({ variantId, unitCost: PRICE, seen: seen?.missing });
    expectFilled(await stock.fillCosts({ variantId, unitCost: PRICE, seen: 2 }));

    expect(codeOf(early)).toEqual([409, 'inventory.order-costs-changed']);
    expect(await kit.goodsOutOf(order)).toMatchObject({ unitCost: PRICE });
    expect(await lostOf('variantId', variantId)).toEqual([[-PRICE, false]]);
  });

  it('keeps one price when two members fill it in at the same moment', async () => {
    const { variantId, itemId } = await withoutPrice('Filled twice at once');
    await gone(itemId, -1);

    const answers = await Promise.all([800, 850].map((unitCost) => stock.fillCosts({ variantId, unitCost, seen: 1 })));

    expect(answers.map(({ status }) => status).sort()).toEqual([204, 409]);
    const kept = answers[0]?.status === 204 ? 800 : 850;
    expect(await lostOf('variantId', variantId)).toEqual([[-kept, false]]);
  });

  it('makes 3 stolen boxes and the one a buyer got the cost they were', async () => {
    const { variantId } = await kit.counted('In a box without a price');
    const box = await boxWithoutPrice([variantId]);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 1);
    await kit.hear(parcelId, 'delivered', BY_STAFF);
    await boxGone(box, -3);
    const before = [await lostOf('packagingId', box), await costsOf(order), await listedBox(box)];

    expectFilled(await stock.fillCosts({ packagingId: box, unitCost: 40, seen: 2 }));

    expect(before).toEqual([
      [[0, true]],
      [expect.objectContaining({ amount: 0, isUnknown: true })],
      expect.objectContaining({ orders: 1, lostUnits: 3, missing: 2, price: null, mayFill: true }),
    ]);
    expect(await lostOf('packagingId', box)).toEqual([[-120, false]]);
    expect(await costsOf(order)).toMatchObject([{ amount: -40, isUnknown: false }]);
    expect(await listedBox(box)).toBeUndefined();
  });

  it('keeps the price that was filled in for a box when its order is sent again', async () => {
    const { variantId } = await kit.counted('Sent again in its box');
    const box = await boxWithoutPrice([variantId]);
    const order = await kit.ordered(variantId, 1);
    const first = await kit.handed(order);
    await kit.consume(order);
    expectFilled(await stock.fillCosts({ packagingId: box, unitCost: 40, seen: 1 }));
    await kit.undispatched(order, first);

    await kit.handed(order);
    await kit.consume(order);

    const [use] = await kit.sql<{ unitCost: number | null }>(
      'SELECT "unitCost" FROM packaging_use WHERE "packagingId" = $1 AND "isWanted"',
      [box],
    );
    expect(use).toEqual({ unitCost: 40 });
  });

  it('still reaches a box that was archived since', async () => {
    const box = await boxWithoutPrice();
    await boxGone(box, -1);
    await kit.sql('UPDATE packaging SET "archivedAt" = now() WHERE id = $1', [box]);

    expect(await listedBox(box)).toMatchObject({ lostUnits: 1, missing: 1 });
    expectFilled(await stock.fillCosts({ packagingId: box, unitCost: 40, seen: 1 }));

    expect(await lostOf('packagingId', box)).toEqual([[-40, false]]);
  });

  it('lists with days only the products those days lack a price of, each with all that lacks it', async () => {
    const [march, today] = [await withoutPrice('Kept in March'), await withoutPrice('Stolen today')];
    const { order, parcelId } = await kit.sentAndHeard(march.variantId, 1);
    await kit.hear(parcelId, 'delivered', BY_STAFF);
    await kit.sql('UPDATE cod_order SET "deliveredAt" = $2 WHERE id = $1', [order.codOrderId, '2026-03-10T10:00:00Z']);
    for (const { itemId } of [march, today]) await gone(itemId, -1);
    const gapsIn = async (from: string, to: string) =>
      (await reads.missingCosts({ from, to, limit: '100' })).items.map((item) => [item.variantId, item.missing]);
    const now = dayOf(new Date(), BUSINESS_TIME_ZONE);

    expect(await gapsIn('2026-03-10', '2026-03-10')).toEqual([[march.variantId, 2]]);
    expect(await gapsIn('2026-03-11', '2026-03-31')).toEqual([]);
    expect(await gapsIn(now, now)).toEqual(
      expect.arrayContaining([
        [march.variantId, 2],
        [today.variantId, 1],
      ]),
    );
  });

  it('asks no price for a box whose order was taken back or came back whole, before the stock worker hears it', async () => {
    const { variantId } = await kit.counted('Boxed, and back again');
    const box = await boxWithoutPrice([variantId]);
    const [takenBack, returned] = [await kit.sentAndHeard(variantId, 1), await kit.sentAndHeard(variantId, 1)];
    const { order: onItsWay } = await kit.sentAndHeard(variantId, 1);
    const sent = await listedBox(box);
    await kit.undispatched(takenBack.order, takenBack.parcelId);
    await kit.hear(returned.parcelId, 'returned', BY_STAFF);
    await kit.cameBack(returned.order, 1, { arrived: 1 });
    await stock.asOwnerOf(kit.a());
    const left = await listedBox(box);

    expectFilled(await stock.fillCosts({ packagingId: box, unitCost: 40, seen: 1 }));

    expect([sent, left]).toMatchObject([{ orders: 3 }, { orders: 1, missing: 1 }]);
    const filled = await kit.sql<{ codOrderId: string }>(
      'SELECT "codOrderId"::text AS "codOrderId" FROM packaging_use WHERE "packagingId" = $1 AND "unitCost" = 40',
      [box],
    );
    expect(filled).toEqual([{ codOrderId: onItsWay.codOrderId }]);
    expect(await listedBox(box)).toBeUndefined();
  });

  it('is told as a change of the past day it moved, for goods and for boxes', async () => {
    const { variantId, itemId } = await withoutPrice('Told later');
    const box = await boxWithoutPrice([variantId]);
    const { order, parcelId } = await kit.sentAndHeard(variantId, 1);
    await kit.hear(parcelId, 'delivered', BY_STAFF);
    await gone(itemId, -1);
    await boxGone(box, -1);
    const ended = new Date();
    const told = async (businessId = kit.a().businessId) =>
      (
        await kit.sql<{ kind: string; codOrderId: string | null; recordedAt: Date }>(stockChangesSql(PARAMETERS), [
          ...[businessId, new Date(ended.getTime() - 86_400_000), ended],
        ])
      ).filter(({ recordedAt }) => recordedAt >= ended);
    const before = await told();

    expectFilled(await stock.fillCosts({ packagingId: box, unitCost: 40, seen: 2 }));
    const ofBox = await told();
    expectFilled(await stock.fillCosts({ variantId, unitCost: PRICE, seen: 2 }));

    expect(before).toEqual([]);
    expect(ofBox.map(({ kind, codOrderId }) => [kind, codOrderId]).sort()).toEqual(
      [
        ['cost-filled', null],
        ['cost-filled', order.codOrderId],
      ].sort(),
    );
    expect(await told()).toHaveLength(4);
    expect(await told(kit.b().businessId)).toEqual([]);
  });

  it('reaches an archived store, which the report still counts, when its id is named', async () => {
    const [first, second] = kit.a().stores;
    const { variantId, itemId } = await withoutPrice('Of a store closed since');
    await gone(itemId, -1);
    await stock.asOwnerOf(kit.a(), second);

    await kit.whileArchived(first, async () => {
      const seen = await listed(variantId);
      const unnamed = await stock.fillCosts({ variantId, unitCost: PRICE, seen: 1 });
      const named = await stock.fillCosts({ variantId, unitCost: PRICE, seen: 1, storeId: first.id });

      expect(seen).toMatchObject({ storeId: first.id, isStoreArchived: true, missing: 1, mayFill: true });
      expect([unnamed.status, named.status]).toEqual([404, 204]);
    });
    await stock.asOwnerOf(kit.a());

    expect(await lostOf('variantId', variantId)).toEqual([[-PRICE, false]]);
  });
});

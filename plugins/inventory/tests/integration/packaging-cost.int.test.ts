import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { packagingCostSql, stockLostSql } from '../../index';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packagingKit } from './packaging-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';

const suite = orderStockSuite(963);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const books = orderStockKit(suite, dispatching, orders);
const kit = { ...books, ...returnStockKit(suite, dispatching, books) };
const stock = stockApiKit(dispatching);
const { boxFor, boxed, changed, costsOf } = packagingKit(books, stock);
const BY_STAFF = { source: 'staff', actorId: 1 } as const;

describe('what packaging costs the profit', { timeout: TEST_TIMEOUT_MS }, () => {
  const ended = async (variantId: string, end: 'delivered' | 'returned') => {
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.hear(parcelId, end, BY_STAFF);
    return { order, parcelId };
  };
  const setOn = (column: 'deliveredAt' | 'statusSince' | 'lostAt', { codOrderId }: ConfirmedOrder, at: string) =>
    kit.sql(`UPDATE cod_order SET "${column}" = $2 WHERE id = $1`, [codOrderId, at]);
  const processedOn = (returnId: string, at: string) =>
    kit.sql('UPDATE return_record SET "processedAt" = $2 WHERE id = $1', [returnId, at]);

  it('is its price on the day the buyer got it, and no more when it comes back damaged later', async () => {
    const { variantId, box } = await boxed('Delivered, then back');
    const { order } = await ended(variantId, 'delivered');
    await setOn('deliveredAt', order, '2026-12-28T10:00:00Z');
    await changed(box, { price: 80 });
    await processedOn(await kit.cameBack(order, 2, { arrived: 2, damaged: 2 }), '2027-01-09T10:00:00Z');

    expect(await costsOf(order)).toEqual([{ day: '2026-12-28', amount: -50, isUnknown: false, returnId: null }]);
  });

  it('is its price on the day a refused parcel came back damaged, with that return', async () => {
    const { variantId } = await boxed('Refused, back damaged');
    const { order } = await ended(variantId, 'returned');
    const returnId = await kit.cameBack(order, 2, { arrived: 2, damaged: 2 });
    await processedOn(returnId, '2027-01-09T10:00:00Z');

    expect(await costsOf(order)).toEqual([{ day: '2027-01-09', amount: -50, isUnknown: false, returnId }]);
  });

  it('is its price on the day the parcel was lost', async () => {
    const { variantId } = await boxed('Lost');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 2);
    await kit.markLost(parcelId);
    await setOn('lostAt', order, '2027-01-05T10:00:00Z');

    expect(await costsOf(order)).toEqual([{ day: '2027-01-05', amount: -50, isUnknown: false, returnId: null }]);
  });

  it('falls on the day of the business, inside the period asked for', async () => {
    const { variantId } = await boxed('Just after midnight');
    const { order } = await ended(variantId, 'delivered');
    await setOn('deliveredAt', order, '2026-12-31T23:30:00Z');
    const [december, january] = [
      ['2026-11-30T23:00:00Z', '2026-12-31T23:00:00Z'],
      ['2026-12-31T23:00:00Z', '2027-01-31T23:00:00Z'],
    ] as const;

    expect(await costsOf(order, ...december)).toEqual([]);
    expect((await costsOf(order, ...january)).map(({ day }) => day)).toEqual(['2027-01-01']);
  });

  it('is unknown, as 0, when the packaging had no price at its sale', async () => {
    const { variantId } = await kit.counted('No price');
    const box = await boxFor([variantId], { price: undefined });
    const { order } = await ended(variantId, 'delivered');
    await changed(box, { price: 80 });

    expect(await costsOf(order)).toMatchObject([{ amount: 0, isUnknown: true }]);
  });

  it('is nothing while the parcel is out, back on the shelf or taken back', async () => {
    const { variantId } = await boxed('No cost');
    const out = await kit.sentAndHeard(variantId, 1);
    const back = await ended(variantId, 'returned');
    await kit.cameBack(back.order, 2, { arrived: 2 });
    const takenBack = await kit.sentAndHeard(variantId, 1);
    await kit.undispatched(takenBack.order, takenBack.parcelId);

    for (const { order } of [out, back, takenBack]) expect(await costsOf(order)).toEqual([]);
  });

  it('is no stock lost, whatever became of the parcel, and packaging written off by hand is that alone', async () => {
    const stockLost = async () => {
      const ofShelf = stockLostSql({ business: '$1', from: '$2', before: '$3' });
      const [sum] = await kit.sql<{ amount: string | null }>(
        `SELECT SUM(amount)::text AS amount FROM (${ofShelf}) lost`,
        [...[kit.a().businessId, '-infinity', 'infinity']],
      );
      return Number(sum?.amount ?? 0);
    };
    const { variantId, box } = await boxed('Followed, and written off');
    const before = await stockLost();
    const { order: delivered } = await ended(variantId, 'delivered');
    const { order: back } = await ended(variantId, 'returned');
    await kit.cameBack(back, 2, { arrived: 2, damaged: 2 });
    const { order: lost, parcelId } = await kit.sentAndHeard(variantId, 1);
    await kit.markLost(parcelId);
    await kit.consume(lost);
    const followed = await stockLost();

    await stock.asOwnerOf(kit.a());
    const thrownAway = await stock.adjustPackaging(box, { delta: -2, reason: 'damaged' });

    expect(thrownAway.status, thrownAway.text).toBe(204);
    expect([followed - before, (await stockLost()) - followed]).toEqual([0, -100]);
    for (const order of [delivered, back, lost]) expect(await costsOf(order)).toMatchObject([{ amount: -50 }]);
  });

  it("is never another business's, and names its store and its line", async () => {
    const { variantId } = await boxed('Of A');
    const { order } = await ended(variantId, 'delivered');
    const ofBusiness = (businessId: string) =>
      kit.sql<{ codOrderId: string }>(packagingCostSql({ business: '$1', from: '$2', before: '$3' }), [
        ...[businessId, '-infinity', 'infinity'],
      ]);

    expect(await ofBusiness(kit.b().businessId)).toEqual([]);
    expect((await ofBusiness(kit.a().businessId)).find(({ codOrderId }) => codOrderId === order.codOrderId)).toEqual(
      expect.objectContaining({ storeId: order.storeId, itemId: null, line: 'packaging-used' }),
    );
  });
});

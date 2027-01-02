import { INVENTORY_ERROR_CODES as C, type StockVariantView } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { parcelDoubtKit } from './parcel-doubt-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockReadsKit } from './stock-reads-kit';
import { stockSheetKit } from './stock-sheet-kit';

const suite = orderStockSuite(431);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const doubts = parcelDoubtKit(suite, dispatching, goods);
const stock = stockApiKit(dispatching);
const reads = stockReadsKit(dispatching);
const sheets = stockSheetKit(suite, dispatching);

describe('an option that was removed from its product', { timeout: TEST_TIMEOUT_MS }, () => {
  const removePastTheGuard = (variantId: string) =>
    kit.sql('UPDATE product_variant SET "deletedAt" = now() WHERE id = $1', [variantId]);
  const rowOf = async (variantId: string): Promise<StockVariantView | undefined> =>
    (await reads.listed()).find((row) => row.variantId === variantId);
  const shirt = { id: '', variantId: '' };

  beforeAll(async () => {
    const { variantId } = await stock.productOf('Shirt');
    const { id } = await stock.counted({ variantId, quantity: 40, price: 900, lowQuantity: 50 });
    Object.assign(shirt, { id, variantId });
  });

  it('keeps its 40 shirts at 900 in the stock list and the stock value, none of them for sale', async () => {
    const before = await reads.summary();
    await removePastTheGuard(shirt.variantId);

    const after = await reads.summary();

    expect(before.onShelf).toEqual({ units: 40, value: '36000', unitsWithoutPrice: 0 });
    expect(after.onShelf).toEqual(before.onShelf);
    expect([after.sellable.units, after.lowCount, after.outCount]).toEqual([0, 0, 0]);
    expect(await rowOf(shirt.variantId)).toMatchObject({
      ...{ isRemoved: true, onHand: 40, sellable: 0, price: 900, isLow: false, isOut: false },
    });
  });

  it('is in no downloaded sheet, whose SKU may be that of a new option by now', async () => {
    const { rows } = await sheets.exported();

    expect(rows.map(([variantId]) => variantId)).toEqual(['variant_id']);
  });

  it('takes no new units in and keeps counting', async () => {
    const answers = [
      await stock.add(shirt.id, { quantity: 1 }),
      await stock.adjust(shirt.id, { delta: 1, reason: 'received' }),
      await stock.stop(shirt.id),
    ];

    expect(answers.map(({ status, body }) => [status, body['code']])).toEqual(
      answers.map(() => [409, C.OPTION_REMOVED]),
    );
    expect((await rowOf(shirt.variantId))?.onHand).toBe(40);
  });

  it('is seen by no other business and by no other store', async () => {
    const [, second] = kit.a().stores;
    const ofSecond = await reads.list({ storeIds: second.id });
    await stock.asOwnerOf(kit.b());
    const ofOthers = await reads.list();
    const answer = await stock.adjust(shirt.id, { delta: -1, reason: 'theft_or_loss' });
    await stock.asOwnerOf(kit.a());

    expect([ofSecond.items, ofOthers.items]).toEqual([[], []]);
    expect([answer.status, answer.body['code']]).toEqual([404, C.ITEM_NOT_FOUND]);
  });

  it('leaves the list once its last unit is written off', async () => {
    const answer = await stock.adjust(shirt.id, { delta: -40, reason: 'theft_or_loss' });

    expect(answer.status, answer.text).toBe(200);
    expect(await rowOf(shirt.variantId)).toBeUndefined();
    expect((await reads.summary()).onShelf.units).toBe(0);
  });

  it('stays in the list below 0, until a correction brings it back to 0', async () => {
    const { variantId, itemId } = await kit.counted('Short');
    await kit.sellWhenOut(variantId, true);
    await kit.sentAndHeard(variantId, 7);
    await removePastTheGuard(variantId);

    const before = await rowOf(variantId);
    const answer = await stock.adjust(itemId, { delta: 2, reason: 'correction' });

    expect(before).toMatchObject({ isRemoved: true, onHand: -2, sellable: 0 });
    expect(answer.status, answer.text).toBe(200);
    expect(await rowOf(variantId)).toBeUndefined();
  });

  it('comes back to the list with the 1 unit a buyer returns long after, at its value of 900', async () => {
    const { variantId, itemId } = await kit.counted('Returned late');
    const { order, parcelId } = await kit.sentAndHeard(variantId, 1);
    await kit.hear(parcelId, 'delivered');
    await stock.adjust(itemId, { delta: -4, reason: 'theft_or_loss' });
    await removePastTheGuard(variantId);
    const before = await rowOf(variantId);

    await kit.cameBack(order, 1, { arrived: 1 });

    expect(before).toBeUndefined();
    expect(await rowOf(variantId)).toMatchObject({ isRemoved: true, onHand: 1, price: 900 });
    expect((await reads.summary()).onShelf).toEqual({ units: 1, value: '900', unitsWithoutPrice: 0 });
  });
  it('takes the 2 units of a found parcel that comes back: 5 in the list at 900, none of them for sale', async () => {
    const { order, parcelId, variantId } = await doubts.inDoubt('Found late');
    await doubts.takeOver();
    await kit.consume(order);
    await removePastTheGuard(variantId);
    const onTheRoad = await rowOf(variantId);

    await kit.hear(parcelId, 'returned');
    await kit.consume(order);
    await kit.cameBack(order, 2, { arrived: 2 });

    expect(onTheRoad).toMatchObject({ isRemoved: true, onHand: 3 });
    expect(await rowOf(variantId)).toMatchObject({ isRemoved: true, onHand: 5, sellable: 0, price: 900 });
    await kit.expectBooksToAgree(variantId);
  });
});

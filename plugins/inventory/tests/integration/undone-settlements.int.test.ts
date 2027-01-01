import { beforeAll, describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit } from './dispatch-places-kit';
import { codeOf, missingUnitsKit } from './missing-units-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(897);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const returns = returnStockKit(suite, dispatching, goods);
const kit = { ...goods, ...returns, ...missingUnitsKit(dispatching, goods, returns) };
const { stock } = kit;
const { inTransaction } = stockKit(suite, dispatching);
const bookOf = () => suite.app.get(LocationBook);
const { placesOf, defaultId } = dispatchPlacesKit({ dispatching, kit: goods, stock, inTransaction, bookOf });

describe('a return undone after its missing units were settled', { timeout: TEST_TIMEOUT_MS }, () => {
  beforeAll(() => stock.asOwnerOf(kit.a()));

  const levelsOf = async (variantId: string) => [(await kit.levelOf(variantId)).onHand, await kit.damagedOf(variantId)];

  it('leaves the stock as if neither had happened, tells no settlement, and has nothing open', async () => {
    const units = await kit.missingAfter('Undone whole', { sent: 5, end: 'delivered' });
    const { id, variantId, order, returnId } = units;
    await kit.settled(id, { seen: 4 });
    await kit.settled(id, { outcome: 'damaged', seen: 3 });
    await kit.settled(id, { outcome: 'written-off', seen: 2 });
    const whileBack = await levelsOf(variantId);
    const told = await kit.eventsOf(order);

    await kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });

    expect(whileBack).toEqual([2, 1]);
    expect(await levelsOf(variantId)).toEqual([0, 0]);
    expect(await kit.movesOfReversal(order)).toEqual([
      ['shelf', 'out', 2],
      ['damaged', 'out', 1],
      ['carrier', 'none', 1],
      ['carrier', 'in', 1],
    ]);
    expect(await kit.eventsOf(order)).toEqual(told);
    expect(codeOf(await kit.ask(id, { seen: 1 }))).toEqual([404, 'inventory.missing-not-found']);
    await kit.expectBooksToAgree(variantId);
  });

  it('and the order that came back once more is settled by itself', async () => {
    const { id, variantId, order, parcelId, returnId } = await kit.missingAfter('Back twice', { end: 'delivered' });
    await kit.settled(id);
    await kit.correctEnd(order, 'on_the_way', { reverseReturnIds: [returnId] });
    await kit.hear(parcelId, 'delivered', { source: 'staff', actorId: 1, eventKey: 'delivered-again' });
    const second = await kit.idOf(await kit.cameBack(order, 3, { arrived: 1 }));

    await kit.settled(second);

    expect((await kit.levelOf(variantId)).onHand).toBe(4);
    expect(await kit.figuresOf(second)).toEqual({ restocked: 2, damaged: 0, missing: 1, writtenOff: 0 });
    await kit.expectBooksToAgree(variantId);
  });

  it('leaves found units on a shelf that was counted since', async () => {
    const { id, variantId, itemId, order, returnId } = await kit.missingAfter('Counted after both');
    await kit.settled(id);
    await stock.adjust(itemId, { delta: 0, reason: 'stock_count' });
    const counted = await levelsOf(variantId);

    await kit.undoReturn(order, returnId);

    expect(await levelsOf(variantId)).toEqual(counted);
    expect(await kit.movesOfReversal(order)).toEqual([
      ['shelf', 'none', 0],
      ['carrier', 'none', 1],
    ]);
    await kit.expectBooksToAgree(variantId);
  });

  it('takes off only what was found after a count, and leaves what the return moved before it', async () => {
    const { id, variantId, itemId, order, returnId } = await kit.missingAfter('Counted in between');
    await stock.adjust(itemId, { delta: 0, reason: 'stock_count' });
    await kit.settled(id);
    const [onHand = 0] = await levelsOf(variantId);

    await kit.undoReturn(order, returnId);

    expect(await levelsOf(variantId)).toEqual([onHand - 1, 0]);
    await kit.expectBooksToAgree(variantId);
  });

  it('takes found units off the location they were put at, unless that one was counted since', async () => {
    const [plain, recounted] = [await kit.missingAfter('Put in a shop'), await kit.missingAfter('Shop counted')];
    const [main, shop] = [await defaultId(), await stock.located({ name: 'Shop' })];
    for (const { id } of [plain, recounted]) await kit.settled(id, { quantity: 2, locationId: shop });
    const counted = await stock.adjust(recounted.itemId, { delta: 0, reason: 'stock_count', locationId: shop });
    const before = await placesOf(plain.variantId);

    for (const { order, returnId } of [plain, recounted]) await kit.undoReturn(order, returnId);

    expect(counted.status, counted.text).toBe(200);
    expect(before).toEqual({ [main]: 3, [shop]: 2 });
    expect(await placesOf(plain.variantId)).toEqual({ [main]: 2 });
    expect(await placesOf(recounted.variantId)).toEqual({ [main]: 2, [shop]: 2 });
    await kit.expectBooksToAgree(plain.variantId);
    await kit.expectBooksToAgree(recounted.variantId);
  });

  it('moves nothing for units found while nobody counted the product', async () => {
    const { id, variantId, itemId, order, returnId } = await kit.missingAfter('Found uncounted');
    await stock.stop(itemId);
    await kit.settled(id);
    await stock.counted({ variantId, quantity: 9 });

    await kit.undoReturn(order, returnId);

    expect((await kit.levelOf(variantId)).onHand).toBe(9);
  });
});

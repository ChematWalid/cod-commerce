import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { processKit } from '../../../returns/tests/integration/process-kit';
import { returnsKit } from '../../../returns/tests/integration/returns-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { packStockKit } from './pack-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(962);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const books = orderStockKit(suite, dispatching, orders);
const kit = { ...books, ...returnStockKit(suite, dispatching, books), ...packStockKit(suite, orders, books) };
const returns = returnsKit(suite, dispatching);
const { processReturn } = processKit(dispatching);
const stock = stockApiKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const places = dispatchPlacesKit({
  ...{ dispatching, kit: books, stock, inTransaction },
  bookOf: () => suite.app.get(LocationBook),
});

const openedForAll = async ({ codOrderId }: ConfirmedOrder): Promise<string> => {
  const { items } = await returns.viewOf(codOrderId);
  const chosen = items
    .filter(({ left }) => left > 0)
    .map(({ itemId, componentId, left }) => ({ itemId, componentId, quantity: left }));
  return returns.opened(codOrderId, ...chosen);
};

describe('a pack sent from a second location', { timeout: TEST_TIMEOUT_MS }, () => {
  it('leaves that location and comes back to it, product by product', async () => {
    const { shirt, cap, order } = await kit.twoPacksAndAShirt('From a depot');
    const [main, depot] = [await places.defaultId(), await places.depotWith(shirt, 4)];
    await places.move(cap, depot, 3);

    const parcelId = await places.sent(order, depot);
    const whileAway = [await places.placesOf(shirt), await places.placesOf(cap)];
    await kit.consume(order);
    await kit.hear(parcelId, 'returned', { source: 'staff', actorId: 1 });
    await kit.consume(order);
    const answer = await processReturn(await openedForAll(order), {
      products: [
        { variantId: shirt, totalQuantity: 3, damageQuantity: 0 },
        { variantId: cap, totalQuantity: 2, damageQuantity: 0 },
      ],
    });

    expect(answer.status, answer.text).toBe(200);
    expect(whileAway).toEqual([
      { [main]: 1, [depot]: 1 },
      { [main]: 2, [depot]: 1 },
    ]);
    expect([await places.placesOf(shirt), await places.placesOf(cap)]).toEqual([
      { [main]: 1, [depot]: 4 },
      { [main]: 2, [depot]: 3 },
    ]);
    expect(new Set((await places.stepsOf(order)).map(({ locationId }) => locationId))).toEqual(new Set([depot]));
    for (const variantId of [shirt, cap]) {
      await places.expectPlacesToAddUp(variantId);
      await kit.expectBooksToAgree(variantId);
    }
  });
});

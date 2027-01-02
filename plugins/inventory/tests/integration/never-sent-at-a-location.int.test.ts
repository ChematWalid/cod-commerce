import { describe, expect, it } from 'vitest';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit } from './dispatch-places-kit';
import { foundCountKit } from './found-count-kit';
import { orderStockSuite } from './order-stock-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(474);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const counting = foundCountKit(suite, dispatching, orders);
const { kit, stock, unconfirmed, count, sentOnce, neverSent, provenNone, expectShelf } = counting;
const { inTransaction } = stockKit(suite, dispatching);
const bookOf = () => suite.app.get(LocationBook);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf });

describe('a parcel that never left a location whose units are gone', { timeout: TEST_TIMEOUT_MS }, () => {
  it.each([
    ['a member says so', neverSent, 2, 6],
    ['the carrier proves it', provenNone, 2, 6],
    ['a member says so, one unit left', neverSent, 1, 7],
  ] as const)('is settled all the same, the rest from the default one: %s', async (title, answered, taken, units) => {
    const variantId = await kit.aProduct(`Gone from the shop, ${title}`);
    const { id: itemId } = await stock.counted({ variantId, quantity: 10, price: 900 });
    const [main, shop] = [await places.defaultId(), await places.depotWith(variantId, 2)];
    const sent = await unconfirmed(false, await kit.ordered(variantId, 2), { locationId: shop });
    const lost = { ...sent, variantId, itemId };
    await count(itemId, 2, { locationId: shop });
    await sentOnce(lost.order, { locationId: shop });
    const other = await kit.ordered(variantId, taken);
    await places.sent(other, shop);
    await kit.consume(other);

    await answered(lost);

    await expectShelf(lost, units);
    expect(await places.placesOf(variantId)).toEqual({ [main]: units });
    await places.expectPlacesToAddUp(variantId);
  });
});

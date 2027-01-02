import { describe, expect, it } from 'vitest';
import { answering, refusing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderProcessKit } from '../../../order-ops/tests/integration/order-process-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { back, dispatchPlacesKit, left, LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(903);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const buyers = orderProcessKit(suite);
const { inTransaction } = stockKit(suite, dispatching);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf: () => suite.app.get(LocationBook) });
const { depotWith, placesOf, defaultId, asked, sent, stepsOf, expectPlacesToAddUp } = places;

describe('a parcel leaves from a location', { timeout: TEST_TIMEOUT_MS }, () => {
  it('takes the units from the named one, once however often the event comes, and undispatched puts them back', async () => {
    const { variantId } = await kit.counted('From the depot');
    const depot = await depotWith(variantId, 3);
    const main = await defaultId();
    const order = await kit.ordered(variantId);

    const parcelId = await sent(order, depot);
    await kit.consume(order);
    await kit.consume(order);
    const whileOut = { places: await placesOf(variantId), steps: await stepsOf(order) };
    await expectPlacesToAddUp(variantId);
    await kit.undispatched(order, parcelId);
    await kit.consume(order);
    await kit.consume(order);

    expect(whileOut).toEqual({ places: { [main]: 2, [depot]: 1 }, steps: [left(depot)] });
    expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: 3 });
    expect(await stepsOf(order)).toEqual([left(depot), back(depot)]);
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });

  it('takes them from the default when none is named, as it was at the request, and when no origin was kept', async () => {
    const { variantId } = await kit.counted('From the default');
    const depot = await depotWith(variantId, 2);
    const main = await defaultId();
    const [first, second] = [await kit.ordered(variantId, 1), await kit.ordered(variantId, 1)];

    const { parcelId } = await asked(first);
    await stock.makeDefault(depot);
    await dispatching.run(parcelId);
    await kit.handed(second);
    await stock.makeDefault(main);
    for (const order of [first, second]) await kit.consume(order);

    expect([await stepsOf(first), await stepsOf(second)]).toEqual([[left(main, 1)], [left(depot, 1)]]);
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });

  it('refuses one that lacks the units, says where they are, opens no parcel and asks no carrier', async () => {
    const { variantId } = await kit.counted('Short at the depot');
    await kit.sellWhenOut(variantId, false);
    const depot = await depotWith(variantId, 1);
    const order = await kit.ordered(variantId);
    const creates = fakes.finds.creates.length;

    const { failures } = await asked(order, depot);

    const at = (quantity: number) => expect.objectContaining({ item: 'Short at the depot', quantity }) as unknown;
    expect(failures).toEqual([
      { codOrderId: order.codOrderId, reason: 'locationShort', detail: null, unitsAt: [at(4), at(1)] },
    ]);
    expect(await kit.sql('SELECT 1 FROM parcel WHERE "codOrderId" = $1', [order.codOrderId])).toEqual([]);
    expect(fakes.finds.creates).toHaveLength(creates);
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });

  it('keeps a store that is short as a whole apart from a location that is', async () => {
    const { variantId } = await kit.counted('Short everywhere');
    await kit.sellWhenOut(variantId, false);
    const depot = await depotWith(variantId, 2);
    const order = await kit.ordered(variantId);

    const { parcelId, failures } = await asked(order, depot);
    await kit.sql('UPDATE stock_level SET "stockOnHand" = 1 WHERE "productVariantId" = $1', [variantId]);
    await kit.sql('UPDATE inventory_elsewhere SET quantity = 1 WHERE "variantId" = $1', [variantId]);
    await dispatching.run(parcelId);

    expect(failures).toEqual([]);
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'failed', reason: 'stockShort' });
    expect(await kit.movesOf(order)).toEqual([]);
  });

  it('leaves the last units to the first of two parcels: the second is short there, before any sale row', async () => {
    const { variantId } = await kit.counted('Last ones at the depot');
    await kit.sellWhenOut(variantId, false);
    const depot = await depotWith(variantId, 2);
    const [first, second] = [await kit.ordered(variantId), await kit.ordered(variantId)];
    const { parcelId: firstId } = await asked(first, depot);
    const { parcelId: secondId } = await asked(second, depot);

    const ran = await kit.whileHeld(LOCK_LEVEL_SQL, variantId, [
      () => dispatching.run(firstId),
      () => dispatching.run(secondId),
    ]);

    expect(ran.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
    expect(await dispatching.rowOf(firstId)).toMatchObject({ state: 'dispatched', reason: null });
    expect(await dispatching.rowOf(secondId)).toMatchObject({ state: 'failed', reason: 'locationShort' });
    expect(await kit.movesOf(second)).toEqual([]);
    for (const order of [first, second]) await kit.consume(order);
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });

  it('sells past it when the product is sold when out: the store gives the remainder', async () => {
    const { variantId } = await kit.counted('Sold when out');
    await kit.sellWhenOut(variantId, true);
    const depot = await depotWith(variantId, 1);
    const main = await defaultId();
    const order = await kit.ordered(variantId);

    await sent(order, depot);
    await kit.consume(order);

    expect(await stepsOf(order)).toEqual([left(depot, 1), left(main, 1)]);
    expect(await placesOf(variantId)).toEqual({ [main]: 3 });
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });

  it('ships a parcel the carrier has already though its location ran short meanwhile', async () => {
    const { variantId } = await kit.counted('Short, but at the carrier');
    await kit.sellWhenOut(variantId, false);
    const depot = await depotWith(variantId, 2);
    const main = await defaultId();
    const order = await kit.ordered(variantId);
    const { parcelId } = await asked(order, depot);
    await places.move(variantId, depot, -1);
    await kit.sql(`UPDATE parcel SET "trackingNumber" = 'AT-CARRIER-1' WHERE id = $1`, [parcelId]);

    await dispatching.run(parcelId);
    await kit.consume(order);

    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    expect(await stepsOf(order)).toEqual([left(depot, 1), left(main, 1)]);
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });

  it('puts back the units of a parcel the carrier refuses, and journals nothing', async () => {
    const { variantId } = await kit.counted('Refused after its sale');
    const depot = await depotWith(variantId, 2);
    const order = await kit.ordered(variantId);
    const { parcelId } = await asked(order, depot);

    fakes.finds.script.push(refusing('carrierRejected'));
    await dispatching.run(parcelId);
    await kit.consume(order);

    expect((await placesOf(variantId))[depot]).toBe(2);
    expect(await stepsOf(order)).toEqual([]);
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });

  it('is not closed while its parcel is being sent', async () => {
    const { variantId } = await kit.counted('Being sent');
    const depot = await depotWith(variantId, 2);
    const order = await kit.ordered(variantId);
    const { parcelId } = await asked(order, depot);
    let closing: unknown;

    fakes.finds.script.push(async (input, make) => {
      closing = await stock.closeLocation(depot);
      return answering({})(input, make);
    });
    await dispatching.run(parcelId);

    expect(closing).toMatchObject({ status: 409, body: { code: 'inventory.location-is-sending' } });
    expect((await stock.closeLocation(depot)).status).toBeLessThan(300);
    await expectPlacesToAddUp(variantId);
  });

  it('is not closed for a shipment opened by hand, and support is named instead of waiting', async () => {
    const { variantId } = await kit.counted('Opened by hand');
    const depot = await depotWith(variantId, 2);
    const main = await defaultId();
    const order = await kit.ordered(variantId);
    await stock.makeDefault(depot);
    await buyers.fulfil(kit.storeOf(kit.a()), order.orderId);
    await stock.makeDefault(main);

    const closing = await stock.closeLocation(depot);

    const { orderNumber } = await dispatching.orderRowOf(order);
    expect(closing).toMatchObject({ status: 409, body: { code: 'inventory.shipment-unfinished', orderNumber } });
  });

  it('records both locations of an order undispatched and sent from another one', async () => {
    const { variantId } = await kit.counted('Sent from elsewhere');
    const [depot, shop] = [await depotWith(variantId, 2), await depotWith(variantId, 2)];
    const order = await kit.ordered(variantId);

    const first = await sent(order, depot);
    await kit.consume(order);
    await kit.undispatched(order, first);
    await sent(order, shop);
    await kit.consume(order);

    expect(await stepsOf(order)).toEqual([left(depot), back(depot), left(shop)]);
    expect(await placesOf(variantId)).toMatchObject({ [depot]: 2 });
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });
});

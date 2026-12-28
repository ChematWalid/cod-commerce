import { CarrierNoAnswerError } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { losing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit, left } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(906);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf: () => suite.app.get(LocationBook) });
const { depotWith, placesOf, defaultId, asked, sent, stepsOf, expectPlacesToAddUp } = places;
const { takenOver } = takeoverKit(suite, dispatching);

describe('a parcel whose location changed since it was asked for', { timeout: TEST_TIMEOUT_MS }, () => {
  const expectBooks = async (variantId: string): Promise<void> => {
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  };

  it('ships though the location is short, when the carrier turns out to have it', async () => {
    const { variantId } = await kit.counted('Taken over while short');
    await kit.sellWhenOut(variantId, false);
    const depot = await depotWith(variantId, 2);
    const main = await defaultId();
    const order = await kit.ordered(variantId);

    await takenOver(() => places.move(variantId, depot, -1), order, { locationId: depot });
    await kit.consume(order);

    expect(await stepsOf(order)).toEqual([left(depot, 1), left(main, 1)]);
    expect(await placesOf(variantId)).toEqual({ [main]: 3 });
    await expectBooks(variantId);
  });

  it('moves the units an open fulfilment took elsewhere to its own location', async () => {
    const { variantId } = await kit.counted('Opened by hand elsewhere');
    const depot = await depotWith(variantId, 2);
    const main = await defaultId();
    const order = await kit.ordered(variantId);
    await kit.port.opened(kit.a(), order);
    const whileOpen = await placesOf(variantId);

    await sent(order, depot);
    await kit.consume(order);

    expect(whileOpen).toEqual({ [main]: 1, [depot]: 2 });
    expect(await placesOf(variantId)).toEqual({ [main]: 3 });
    expect(await stepsOf(order)).toEqual([left(depot)]);
    await expectBooks(variantId);
  });

  it('leaves from the default when its location was closed before its job', async () => {
    const { variantId } = await kit.counted('Closed before the job');
    const depot = await depotWith(variantId, 2);
    const main = await defaultId();
    const order = await kit.ordered(variantId);
    const { parcelId } = await asked(order, depot);
    await places.move(variantId, depot, -2);
    expect((await stock.closeLocation(depot)).status).toBeLessThan(300);

    await dispatching.run(parcelId);
    await kit.consume(order);

    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    expect(await stepsOf(order)).toEqual([left(main)]);
    expect(await placesOf(variantId)).toEqual({ [main]: 3 });
    await expectBooks(variantId);
  });

  it.each([
    ['some of the units', 1],
    ['none of the units', 0],
  ])('keeps its units after a lost answer when it is no longer sold when out and gave %s', async (title, atDepot) => {
    const { variantId } = await kit.counted(`Answer lost, ${title}`);
    await kit.sellWhenOut(variantId, true);
    const depot = await stock.located();
    if (atDepot > 0) await places.move(variantId, depot, atDepot);
    const main = await defaultId();
    const order = await kit.ordered(variantId);
    const { parcelId, failures } = await asked(order, depot);
    expect(failures).toEqual([]);
    fakes.finds.script.push(losing(new CarrierNoAnswerError()));
    await expect(dispatching.run(parcelId)).rejects.toThrow();
    await kit.sellWhenOut(variantId, false);

    await dispatching.run(parcelId);
    await kit.consume(order);

    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    expect(await stepsOf(order)).toEqual([...(atDepot > 0 ? [left(depot, 1)] : []), left(main, 2 - atDepot)]);
    await expectBooks(variantId);
  });
});

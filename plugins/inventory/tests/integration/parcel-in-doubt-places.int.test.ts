import { describe, expect, it } from 'vitest';
import { refusing } from '../../../carriers/tests/fixtures/dispatching-carrier';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit, fakes } from '../../../carriers/tests/integration/dispatch-kit';
import { takeoverKit } from '../../../carriers/tests/integration/parcel-takeover-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { parcelDoubtKit } from './parcel-doubt-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(939);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf: () => suite.app.get(LocationBook) });
const { unconfirmed } = takeoverKit(suite, dispatching);
const { settle, takeOver } = parcelDoubtKit(suite, dispatching, kit);

const inDoubtFromDepot = async (title: string) => {
  const { variantId } = await kit.counted(title);
  await kit.sellWhenOut(variantId, false);
  const depot = await places.depotWith(variantId, 2);
  const main = await places.defaultId();
  const lost = await unconfirmed(true, await kit.ordered(variantId), { locationId: depot });
  return { ...lost, variantId, depot, main };
};

const askAgain = async ({ codOrderId }: ConfirmedOrder, choices: object = {}) => {
  const agentId = await dispatching.account('finds');
  return dispatching.dispatch({ ids: [codOrderId], agentId, retryUnanswered: true, ...choices });
};

const sendAgain = async (order: ConfirmedOrder, choices: object = {}) => {
  expect((await askAgain(order, choices)).failures).toEqual([]);
  return dispatching.jobs[0]?.parcelId ?? '';
};

describe('the location of the units of an unanswered dispatch', { timeout: TEST_TIMEOUT_MS }, () => {
  it('stays the one they were taken from when a second attempt names none and the carrier refuses it', async () => {
    const lost = await inDoubtFromDepot('In doubt from the depot');
    const second = await sendAgain(lost.order);
    fakes.finds.script.push(refusing('wrongPhone'));

    await dispatching.run(second);

    expect(await places.placesOf(lost.variantId)).toEqual({ [lost.main]: 3 });
  });

  it('keeps them for a second parcel though the location alone could not give them any more', async () => {
    const { variantId } = await kit.counted('In doubt from two locations');
    await kit.sellWhenOut(variantId, true);
    const depot = await places.depotWith(variantId, 1);
    const main = await places.defaultId();
    const { order } = await unconfirmed(true, await kit.ordered(variantId), { locationId: depot });
    await kit.sellWhenOut(variantId, false);

    const second = await sendAgain(order);
    await dispatching.run(second);
    await kit.consume(order);

    expect(await dispatching.rowOf(second)).toMatchObject({ state: 'dispatched' });
    expect(await places.placesOf(variantId)).toEqual({ [main]: 3 });
    await places.expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });

  it('refuses another one until it is answered that the parcel was never sent', async () => {
    const { order, parcelId, variantId, depot, main } = await inDoubtFromDepot('Another location while in doubt');
    const other = await kit.ordered((await kit.counted('Beside an order in doubt')).variantId);
    const agentId = await dispatching.account('finds');
    const ids = [order.codOrderId, other.codOrderId];

    const bulk = await dispatching.dispatch({ ids, agentId, retryUnanswered: true, locationId: main });
    const opened = dispatching.jobs.map((job) => job.parcelId);
    const placesInDoubt = await places.placesOf(variantId);
    await settle(order, { parcelId, answer: 'neverSent' });
    const second = await sendAgain(order, { locationId: main });
    await dispatching.run(second);
    await kit.consume(order);

    expect(bulk.failures).toEqual([{ codOrderId: order.codOrderId, reason: 'locationInDoubt', detail: null }]);
    expect(opened).toHaveLength(1);
    expect(await dispatching.rowOf(opened[0] ?? '')).toMatchObject({ codOrderId: other.codOrderId });
    expect(placesInDoubt).toEqual({ [main]: 3 });
    expect(await places.placesOf(variantId)).toEqual({ [main]: 1, [depot]: 2 });
    await places.expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });

  it('is where they go back to once the parcel is settled as never sent', async () => {
    const { order, parcelId, variantId, depot, main } = await inDoubtFromDepot('Never sent from the depot');

    expect((await settle(order, { parcelId, answer: 'neverSent' })).status).toBe(200);
    await kit.consume(order);

    expect(await places.placesOf(variantId)).toEqual({ [main]: 3, [depot]: 2 });
    await places.expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });

  it('is where they leave from again when the second parcel is taken back', async () => {
    const lost = await inDoubtFromDepot('Second taken back to the depot');
    const second = await sendAgain(lost.order, { locationId: lost.depot });
    await dispatching.run(second);
    await kit.consume(lost.order);

    await kit.undispatched(lost.order, second);

    expect(await places.placesOf(lost.variantId)).toEqual({ [lost.main]: 3 });
  });

  it('serves a parcel found after it was said never sent, though the location is short by then', async () => {
    const { order, parcelId, variantId, depot, main } = await inDoubtFromDepot('Found while short');
    await settle(order, { parcelId, answer: 'neverSent' });
    await places.move(variantId, depot, -1);
    await takeOver();

    const settled = await settle(order, { parcelId, answer: 'carrierHasIt' });
    await kit.consume(order);

    expect(settled.status, JSON.stringify(settled.body)).toBe(200);
    expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
    expect(await places.placesOf(variantId)).toEqual({ [main]: 3 });
    await places.expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  });
});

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

const sendAgainFrom = async (locationId: string, { codOrderId }: ConfirmedOrder) => {
  const agentId = await dispatching.account('finds');
  const again = { ids: [codOrderId], agentId, retryUnanswered: true, locationId };
  expect((await dispatching.dispatch(again)).failures).toEqual([]);
  return dispatching.jobs[0]?.parcelId ?? '';
};

describe('the location of the units of an unanswered dispatch', { timeout: TEST_TIMEOUT_MS }, () => {
  it('stays the one they were taken from when a second attempt asks for another and is refused', async () => {
    const lost = await inDoubtFromDepot('In doubt from the depot');
    const second = await sendAgainFrom(lost.main, lost.order);
    fakes.finds.script.push(refusing('wrongPhone'));

    await dispatching.run(second);

    expect(await places.placesOf(lost.variantId)).toEqual({ [lost.main]: 3 });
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
    const second = await sendAgainFrom(lost.main, lost.order);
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

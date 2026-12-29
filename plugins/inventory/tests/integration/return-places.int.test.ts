import { PERMISSION_CATALOG, type PermissionKey } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { type ConfirmedOrder, dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { acceptanceKit } from '../../../returns/tests/integration/acceptance-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit, LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(911);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const kit = { ...goods, ...returnStockKit(suite, dispatching, goods) };
const stock = stockApiKit(dispatching);
const acceptance = acceptanceKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const bookOf = () => suite.app.get(LocationBook);
const places = dispatchPlacesKit({ dispatching, kit: goods, stock, inTransaction, bookOf });
const { depotWith, placesOf, defaultId, sent, stepsOf, expectPlacesToAddUp } = places;

const LOCK_LOCATION_SQL = 'SELECT 1 FROM inventory_location WHERE id = $1 FOR UPDATE';
const WITHOUT_LOCATIONS: readonly PermissionKey[] = PERMISSION_CATALOG.map(({ key }) => key).filter(
  (key) => key !== 'inventory.locations.view',
);

interface Away {
  readonly variantId: string;
  readonly itemId: string;
  readonly depot: string;
  readonly main: string;
  readonly order: ConfirmedOrder;
}

describe("returned goods at the store's locations", { timeout: TEST_TIMEOUT_MS }, () => {
  const { a, b } = kit;
  const delivered = async (title: string): Promise<Away> => {
    const { variantId, itemId } = await kit.counted(title);
    const [main, depot] = [await defaultId(), await depotWith(variantId, 3)];
    const order = await kit.ordered(variantId);
    const parcelId = await sent(order, depot);
    await kit.consume(order);
    await kit.hear(parcelId, 'delivered');
    return { variantId, itemId, depot, main, order };
  };
  const expectBooks = async (variantId: string): Promise<void> => {
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  };
  const locatedAt = async (business: BusinessFixture, store: StoreFixture = business.stores[0]): Promise<string> => {
    await stock.asOwnerOf(business, store);
    const id = await stock.located();
    await stock.asOwnerOf(a());
    return id;
  };
  const refused = async ({ order }: Away, returnId: string, locationId: string): Promise<RestAnswer> => {
    const before = await stock.writtenIn(a());
    const answer = await kit.askToProcess(order, returnId, { arrived: 2, locationId });
    expect(await stock.writtenIn(a())).toEqual(before);
    return answer;
  };

  it('go back where the parcel left from, and a damaged one nowhere', async () => {
    const { variantId, depot, main, order } = await delivered('Back to its depot');

    await kit.cameBack(order, 2, { arrived: 2, damaged: 1 });

    expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: 2 });
    expect((await stepsOf(order)).slice(1).map(({ reason, locationId }) => [reason, locationId])).toEqual([
      ['return_restocked', depot],
      ['return_damaged', null],
    ]);
    await expectBooks(variantId);
  });

  it('go back to the depot of their parcel when the buyer refused only one of them', async () => {
    const { variantId, depot, main, order } = await delivered('Refused one');
    const kept = await acceptance.keptOf(order.codOrderId, 1);
    const { refusedReturnId } = await acceptance.accepted(order.codOrderId, { kept, cash: 100 });

    await kit.process(order, refusedReturnId ?? '', { arrived: 1 });

    expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: 2 });
    await expectBooks(variantId);
  });

  it('go to the location staff name', async () => {
    const { variantId, depot, main, order } = await delivered('Put elsewhere');
    const shop = await stock.located({ name: 'Shop' });

    await kit.cameBack(order, 2, { arrived: 2, locationId: shop });

    expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: 1, [shop]: 2 });
    await expectBooks(variantId);
  });

  it('go to the default when the location they left from is closed, and the movement says so', async () => {
    const { variantId, depot, main, order } = await delivered('Its depot closed');
    await stock.transfer({ variantId, fromLocationId: depot, toLocationId: main, quantity: 1 });
    await stock.closeLocation(depot);

    await kit.cameBack(order, 2, { arrived: 2 });

    expect(await placesOf(variantId)).toEqual({ [main]: 5 });
    expect((await stepsOf(order)).at(-1)).toMatchObject({ locationId: main, closedLocationId: depot });
    await expectBooks(variantId);
  });

  it('are refused at a location that is closed, of another store or of another business', async () => {
    const away = await delivered('Not at any of these');
    const returnId = await kit.opened(away.order, 2);
    const closed = await stock.located();
    await stock.closeLocation(closed);

    const answers: unknown[] = [];
    for (const locationId of [closed, await locatedAt(a(), a().stores[1]), await locatedAt(b())]) {
      const { status, body } = await refused(away, returnId, locationId);
      answers.push([status, body['code']]);
    }

    expect(answers).toEqual([
      [422, 'returns.location-closed'],
      [422, 'returns.location-not-found'],
      [422, 'returns.location-not-found'],
    ]);
  });

  it('are put at a named location only by a member who sees locations', async () => {
    const away = await delivered('Named by a member');
    const returnId = await kit.opened(away.order, 2);
    await dispatching.api().asMember(a(), WITHOUT_LOCATIONS);

    const named = await refused(away, returnId, away.depot);
    const unnamed = await kit.askToProcess(away.order, returnId, { arrived: 2 });
    await stock.asOwnerOf(a());

    expect([named.status, named.body['code'], unnamed.status]).toEqual([403, 'returns.location-forbidden', 200]);
  });

  it('go to the default when a close comes first, else the close is refused', async () => {
    const away = await delivered('Closing meanwhile');
    const shop = await stock.located({ name: 'Closing' });
    const returnId = await kit.opened(away.order, 2);

    const answers = await kit.whileHeld<unknown>(LOCK_LOCATION_SQL, shop, [
      () => stock.closeLocation(shop),
      () => kit.askToProcess(away.order, returnId, { arrived: 2, locationId: shop }),
    ]);

    expect(answers).toMatchObject([{ value: { status: 204 } }, { value: { status: 200 } }]);
    expect((await stepsOf(away.order)).at(-1)).toMatchObject({ locationId: away.main, closedLocationId: shop });
    await expectBooks(away.variantId);
  });

  it('behind a stopped count move nothing and leave no place', async () => {
    const { variantId, itemId, order } = await delivered('Stopped meanwhile');
    const returnId = await kit.opened(order, 2);

    const answers = await kit.whileHeld<unknown>(LOCK_LEVEL_SQL, variantId, [
      () => stock.stop(itemId),
      () => kit.askToProcess(order, returnId, { arrived: 2 }),
    ]);

    expect(answers).toMatchObject([{ value: { status: 204 } }, { value: { status: 200 } }]);
    expect(await kit.sql('SELECT 1 FROM inventory_elsewhere WHERE "variantId" = $1', [variantId])).toEqual([]);
    expect(await kit.sql('SELECT 1 FROM goods_back_place WHERE "variantId" = $1', [variantId])).toEqual([]);
  });

  it('leave their location again when the return is undone', async () => {
    const { variantId, depot, main, order } = await delivered('Undone');
    const shop = await stock.located({ name: 'Shop' });
    const returnId = await kit.cameBack(order, 2, { arrived: 2, locationId: shop });
    await stock.transfer({ variantId, fromLocationId: shop, toLocationId: depot, quantity: 1 });

    await kit.undoReturn(order, returnId);

    expect(await placesOf(variantId)).toEqual({ [main]: 1, [depot]: 2 });
    expect(
      (await stepsOf(order)).slice(-2).map(({ reason, quantity, locationId }) => [reason, quantity, locationId]),
    ).toEqual([
      ['return_reversed', 1, shop],
      ['return_reversed', 1, main],
    ]);
    await expectBooks(variantId);
  });

  it('of a lost parcel are lost at the location they left from, and found there', async () => {
    const { variantId } = await kit.counted('Lost from a depot');
    const [main, depot] = [await defaultId(), await depotWith(variantId, 3)];
    const order = await kit.ordered(variantId);
    const parcelId = await sent(order, depot);
    await kit.markLost(parcelId);
    await kit.consume(order);
    await kit.correctEnd(order, 'on_the_way');
    await kit.consume(order);

    expect((await stepsOf(order)).map(({ reason, locationId }) => [reason, locationId])).toEqual([
      ['order_dispatched', depot],
      ['parcel_lost', depot],
      ['parcel_lost_reversed', depot],
    ]);
    expect(await placesOf(variantId)).toEqual({ [main]: 2, [depot]: 1 });
    await expectBooks(variantId);
  });

  it('put back too early by a cancellation leave their location when the parcel is lost, and return to it', async () => {
    const { variantId } = await kit.counted('Cancelled, then lost');
    const [main, depot] = [await defaultId(), await depotWith(variantId, 3)];
    const order = await kit.ordered(variantId);
    await places.accountOf();
    const { parcelId } = await kit.takenOver(kit.cancelOrder, order);
    await kit.consume(order);
    const putBack = await placesOf(variantId);
    await kit.markLost(parcelId);
    await kit.consume(order);
    const whileLost = await placesOf(variantId);
    await kit.correctEnd(order, 'on_the_way');
    await kit.consume(order);

    expect(putBack).toEqual({ [main]: 2, [depot]: 3 });
    expect(whileLost).toEqual({ [main]: 0, [depot]: 3 });
    expect(await placesOf(variantId)).toEqual(putBack);
    await expectBooks(variantId);
  });
});

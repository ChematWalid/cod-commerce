import { describe, expect, it } from 'vitest';
import type { OrderParcelView } from '@cod/shared';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { back, dispatchPlacesKit, left, LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(904);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf: () => suite.app.get(LocationBook) });
const { depotWith, placesOf, defaultId, asked, sent, stepsOf, expectPlacesToAddUp } = places;

const LOCK_LOCATION_SQL = 'SELECT 1 FROM inventory_location WHERE id = $1 FOR UPDATE';

describe('units that come back', { timeout: TEST_TIMEOUT_MS }, () => {
  const reroutedOf = async (codOrderId: string) => {
    const answer = await dispatching.api().rest('GET', `/orders/${codOrderId}/parcel`);
    expect(answer.status, answer.text).toBe(200);
    return (answer.body as unknown as OrderParcelView).parcel?.rerouted;
  };

  it('go to the default when their location is closed, and the parcel and the movement say so', async () => {
    const { variantId } = await kit.counted('Closed meanwhile');
    const depot = await depotWith(variantId, 2);
    const main = await defaultId();
    const order = await kit.ordered(variantId);
    const parcelId = await sent(order, depot);
    expect(await reroutedOf(order.codOrderId)).toBeNull();
    expect((await stock.closeLocation(depot)).status).toBeLessThan(300);

    await kit.undispatched(order, parcelId);
    await kit.consume(order);
    await kit.consume(order);

    expect(await stepsOf(order)).toEqual([left(depot), back(main, depot)]);
    expect(await placesOf(variantId)).toEqual({ [main]: 5 });
    expect(await reroutedOf(order.codOrderId)).toMatchObject({ closedLocation: `Depot ${variantId}` });
    await expectBooks(variantId);
  });

  it('name no location to a member who may not see them', async () => {
    const { variantId } = await kit.counted('Closed, not said');
    const depot = await depotWith(variantId, 2);
    const order = await kit.ordered(variantId);
    const parcelId = await sent(order, depot);
    await stock.closeLocation(depot);
    await kit.undispatched(order, parcelId);

    await dispatching.api().asMember(kit.a(), ['orders.view', 'orders.view-all', 'orders.dispatch']);
    const rerouted = await reroutedOf(order.codOrderId);
    await stock.asOwnerOf(kit.a());

    expect(rerouted).toBeNull();
  });

  it('stay without a location when they left before there were any', async () => {
    const { variantId } = await kit.counted('From before locations');
    const order = await kit.ordered(variantId);
    const parcelId = await sent(order);
    await kit.sql(
      `DELETE FROM movement_place WHERE "movementId" IN (SELECT "movementId" FROM goods_move WHERE "codOrderId" = $1)`,
      [order.codOrderId],
    );
    await kit.consume(order);

    await kit.undispatched(order, parcelId);
    await kit.consume(order);

    expect(await stepsOf(order)).toEqual([left(null), back(null)]);
    await expectBooks(variantId);
  });

  it('go back to their location after the count was stopped and started again, with the new count kept', async () => {
    const { variantId, itemId } = await kit.counted('Counted again');
    const depot = await depotWith(variantId, 2);
    const main = await defaultId();
    const order = await kit.ordered(variantId);
    const parcelId = await sent(order, depot);
    await kit.consume(order);
    await stock.stop(itemId);
    await stock.counted({ variantId, quantity: 7, price: 900 });

    await kit.undispatched(order, parcelId);
    await kit.consume(order);

    expect(await placesOf(variantId)).toEqual({ [main]: 7, [depot]: 2 });
    expect((await kit.levelOf(variantId)).onHand).toBe(9);
    expect(await stepsOf(order)).toEqual([left(depot), back(depot)]);
  });

  it('go back to their location, the new count kept, also when nobody had heard they left', async () => {
    const { variantId, itemId } = await kit.counted('Counted again, unheard');
    const depot = await depotWith(variantId, 2);
    const main = await defaultId();
    const order = await kit.ordered(variantId);
    const parcelId = await sent(order, depot);
    await stock.stop(itemId);
    await stock.counted({ variantId, quantity: 7, price: 900 });

    await kit.undispatched(order, parcelId);
    await Promise.all([kit.consume(order), kit.consume(order)]);
    await kit.consume(order);

    expect(await placesOf(variantId)).toEqual({ [main]: 7, [depot]: 2 });
    expect((await kit.levelOf(variantId)).onHand).toBe(9);
    expect(await stepsOf(order)).toEqual([back(depot)]);
  });

  it('go nowhere when nobody counts them any more', async () => {
    const { variantId, itemId } = await kit.counted('No longer counted');
    const depot = await depotWith(variantId, 2);
    const order = await kit.ordered(variantId);
    const parcelId = await sent(order, depot);
    await stock.stop(itemId);

    await kit.undispatched(order, parcelId);
    await kit.consume(order);

    expect(await kit.sql('SELECT 1 FROM inventory_elsewhere WHERE "variantId" = $1', [variantId])).toEqual([]);
    expect(await stepsOf(order)).toEqual([left(depot)]);
  });

  const expectBooks = async (variantId: string): Promise<void> => {
    await expectPlacesToAddUp(variantId);
    await kit.expectBooksToAgree(variantId);
  };

  describe('take turns with who changes the locations', () => {
    const outFromADepot = async (title: string) => {
      const { variantId, itemId } = await kit.counted(title);
      const depot = await depotWith(variantId, 2);
      const order = await kit.ordered(variantId);
      const parcelId = await sent(order, depot);
      await kit.undispatchAsked(order);
      return { variantId, itemId, depot, parcelId };
    };
    const settledOf = (answers: PromiseSettledResult<unknown>[]) =>
      answers.map((answer): unknown => (answer.status === 'fulfilled' ? answer.value : answer.reason));

    it('a close that comes first sends them to the default', async () => {
      const { variantId, depot, parcelId } = await outFromADepot('Closed first');

      const [closed, taken] = settledOf(
        await kit.whileHeld<unknown>(LOCK_LOCATION_SQL, depot, [
          () => stock.closeLocation(depot),
          () => kit.runParcelAction(parcelId),
        ]),
      );

      expect(closed).toMatchObject({ body: {} });
      expect(taken).toBeUndefined();
      expect(await placesOf(variantId)).toEqual({ [await defaultId()]: 5 });
      await expectPlacesToAddUp(variantId);
    });

    it('a close that comes second finds them back and is refused', async () => {
      const { variantId, depot, parcelId } = await outFromADepot('Back first');

      const [, closed] = settledOf(
        await kit.whileHeld<unknown>(LOCK_LOCATION_SQL, depot, [
          () => kit.runParcelAction(parcelId),
          () => stock.closeLocation(depot),
        ]),
      );

      expect(closed).toMatchObject({ status: 409, body: { code: 'inventory.location-holds-stock' } });
      expect((await placesOf(variantId))[depot]).toBe(2);
      await expectPlacesToAddUp(variantId);
    });

    it('a dispatch behind a new default leaves from the new one', async () => {
      const { variantId } = await kit.counted('Behind a new default');
      const depot = await depotWith(variantId, 2);
      const main = await defaultId();
      const order = await kit.ordered(variantId);
      await places.accountOf();

      const answers = await kit.whileHeld<unknown>(LOCK_LOCATION_SQL, depot, [
        () => stock.makeDefault(depot),
        () => asked(order),
      ]);
      await stock.makeDefault(main);

      expect(answers.map(({ status }) => status)).toEqual(['fulfilled', 'fulfilled']);
      expect(
        await kit.sql('SELECT "locationId"::text AS "locationId" FROM parcel_origin WHERE "codOrderId" = $1', [
          order.codOrderId,
        ]),
      ).toEqual([{ locationId: depot }]);
    });

    it('a dispatch behind a stopped count writes no place', async () => {
      const { variantId, itemId } = await kit.counted('Behind a stopped count');
      const depot = await depotWith(variantId, 2);
      const order = await kit.ordered(variantId);
      const { parcelId } = await asked(order, depot);

      const [stopped, ran] = settledOf(
        await kit.whileHeld<unknown>(LOCK_LEVEL_SQL, variantId, [
          () => stock.stop(itemId),
          () => dispatching.run(parcelId),
        ]),
      );

      expect([stopped, ran]).toMatchObject([{ body: {} }, undefined]);
      expect(await dispatching.rowOf(parcelId)).toMatchObject({ state: 'dispatched' });
      expect(await kit.movesOf(order)).toEqual([{ units: 2, isCounted: false, unitCost: null }]);
      expect(
        await kit.sql(
          `SELECT 1 FROM movement_place place JOIN goods_move move ON move."movementId" = place."movementId"
             WHERE move."codOrderId" = $1`,
          [order.codOrderId],
        ),
      ).toEqual([]);
    });
  });
});

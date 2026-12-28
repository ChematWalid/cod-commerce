import { describe, expect, it } from 'vitest';
import type { DispatchOrderView, PermissionKey } from '@cod/shared';
import { TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { PlacedMovesRepository } from '../../infrastructure/locations/placed-moves.repository';
import { ParcelOriginRepository } from '../../infrastructure/locations/parcel-origin.repository';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(905);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf: () => suite.app.get(LocationBook) });
const { depotWith, asked, accountOf } = places;

const DISPATCH: readonly PermissionKey[] = ['orders.view', 'orders.view-all', 'orders.dispatch'];
const UNKNOWN_ID = '9007199254740881';

describe('a location a dispatch may not name', { timeout: TEST_TIMEOUT_MS }, () => {
  const { a, b, storeOf } = kit;
  const requestFrom = async (locationId: string, title: string) => {
    const { variantId } = await kit.counted(title);
    const { codOrderId } = await kit.ordered(variantId);
    return { ids: [codOrderId], agentId: await accountOf(), locationId };
  };
  const locatedAt = async (business = a(), store = storeOf(business), change: object = {}): Promise<string> => {
    await stock.asOwnerOf(business, store);
    const id = await stock.located(change);
    await stock.asOwnerOf(a());
    return id;
  };
  const refusalOf = async (body: object) => {
    const written = async () => [await stock.writtenIn(a()), await stock.writtenIn(b())];
    const parcels = () => kit.sql('SELECT id FROM parcel ORDER BY id');
    const before = [await written(), await parcels()];
    const answers = [
      await dispatching.api().rest('POST', '/orders/dispatch', body),
      await dispatching.api().rest('POST', '/orders/dispatch/preflight', body),
    ];
    expect([await written(), await parcels()]).toEqual(before);
    return answers.map(({ status, body: { code } }) => [status, code]);
  };
  const both = <T>(answer: T): T[] => [answer, answer];

  it.each([
    ["another business's", () => locatedAt(b())],
    ["the business's other store's", () => locatedAt(a(), a().stores[1])],
    ['an unknown one', () => Promise.resolve(UNKNOWN_ID)],
  ])('is not found: %s', async (title, locate) => {
    const body = await requestFrom(await locate(), title);

    expect(await refusalOf(body)).toEqual(both([404, 'carriers.location-not-found']));
  });

  it('is unavailable: a closed one and one that ships nothing', async () => {
    const closed = await locatedAt();
    await stock.closeLocation(closed);
    const notShipping = await locatedAt(a(), storeOf(a()), { shipsFromHere: false });

    for (const id of [closed, notShipping]) {
      expect(await refusalOf(await requestFrom(id, `Unavailable ${id}`))).toEqual(
        both([409, 'carriers.location-unavailable']),
      );
    }
  });

  it('is any, for a member who may not see locations; the default still serves, and hides where units are', async () => {
    const depot = await locatedAt();
    const { variantId } = await kit.counted('Hidden locations');
    await kit.sellWhenOut(variantId, false);
    await places.move(variantId, depot, 4);
    const order = await kit.ordered(variantId);
    const body = { ids: [order.codOrderId], agentId: await accountOf(), locationId: depot };

    await dispatching.api().asMember(a(), DISPATCH);
    const named = await refusalOf(body);
    const { failures } = await asked(order);
    await dispatching.api().asMember(a(), [...DISPATCH, 'inventory.locations.view']);
    const seeing = await asked(order);
    const shown = await dispatching.api().rest('POST', '/orders/dispatch/orders', { ids: body.ids });
    await stock.asOwnerOf(a());

    expect(named).toEqual(both([403, 'carriers.location-forbidden']));
    const short = [{ codOrderId: order.codOrderId, reason: 'locationShort', detail: null }];
    expect([failures, seeing.failures]).toEqual([short, short]);
    const [seen] = shown.body as unknown as DispatchOrderView[];
    expect(seen?.origins).toContainEqual({ id: depot, name: 'Depot', isDefault: false });
  });
});

describe('the database', { timeout: TEST_TIMEOUT_MS }, () => {
  it('refuses at commit places that do not add up to the units of their movement', async () => {
    const { variantId } = await kit.counted('Adds up');
    const depot = await depotWith(variantId, 2);
    const order = await kit.ordered(variantId);
    const { parcelId } = await asked(order, depot);
    await dispatching.run(parcelId);
    const [move] = await kit.sql<{ movementId: string }>(
      'SELECT "movementId"::text AS "movementId" FROM goods_move WHERE "codOrderId" = $1',
      [order.codOrderId],
    );
    const added = (units: readonly number[]) =>
      inTransaction(kit.a(), (scope) =>
        suite.app.get(PlacedMovesRepository).add(
          { scope, storeId: order.storeId },
          move?.movementId ?? '',
          units.map((each) => ({ locationId: depot, units: each })),
        ),
      );

    await expect(added([1])).rejects.toMatchObject({ driverError: { code: '23514' } });
    await expect(added([1, -1])).resolves.toBeUndefined();
  });

  it("refuses the location of another business as a parcel's origin", async () => {
    const order = await kit.ordered(await kit.aProduct('Foreign origin'));
    const parcelId = await dispatching.parcel(order, await accountOf());
    await stock.asOwnerOf(kit.b());
    const originId = await stock.located();
    await stock.asOwnerOf(kit.a());
    const { codOrderId, storeId } = order;

    const kept = inTransaction(kit.a(), (scope) =>
      suite.app.get(ParcelOriginRepository).insert(scope, { parcelId, codOrderId, storeId, originId }),
    );

    await expect(kept).rejects.toMatchObject({ driverError: { code: '23503' } });
  });
});

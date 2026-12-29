import { PERMISSION_CATALOG, type PermissionKey } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { LocationBook } from '../../application/locations/location-book.service';
import { dispatchPlacesKit, LOCK_LEVEL_SQL } from './dispatch-places-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockKit } from './stock-kit';

const suite = orderStockSuite(910);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const { inTransaction } = stockKit(suite, dispatching);
const places = dispatchPlacesKit({ dispatching, kit, stock, inTransaction, bookOf: () => suite.app.get(LocationBook) });
const { placesOf, defaultId, expectPlacesToAddUp } = places;

interface Goods {
  readonly variantId: string;
  readonly itemId: string;
}
type Act = (goods: Goods, at: object) => Promise<RestAnswer>;

const ACTS: readonly (readonly [string, Act])[] = [
  ['a batch', ({ variantId }, at) => stock.batch([{ variantId, quantity: 2 }], undefined, at)],
  ['Add stock', ({ itemId }, at) => stock.add(itemId, { quantity: 2, ...at })],
  ['an adjustment', ({ itemId }, at) => stock.adjust(itemId, { delta: 2, reason: 'correction', ...at })],
];
const WITHOUT_LOCATIONS: readonly PermissionKey[] = PERMISSION_CATALOG.map(({ key }) => key).filter(
  (key) => key !== 'inventory.locations.view',
);

describe('stock acts at a location', { timeout: TEST_TIMEOUT_MS }, () => {
  const { a, b } = kit;
  const saying = ({ status, body: { code } }: RestAnswer) => [status, code];
  const locatedAt = async (business: BusinessFixture, store: StoreFixture = business.stores[0]): Promise<string> => {
    await stock.asOwnerOf(business, store);
    const id = await stock.located();
    await stock.asOwnerOf(a());
    return id;
  };
  const refusedWithoutAWrite = async (act: Act, goods: Goods, at: object): Promise<RestAnswer> => {
    const before = [await stock.writtenIn(a()), await stock.writtenIn(b())];
    const answer = await act(goods, at);
    expect([await stock.writtenIn(a()), await stock.writtenIn(b())]).toEqual(before);
    return answer;
  };

  it.each(ACTS)('%s changes the named location, else the default', async (_name, act) => {
    const goods = await kit.counted('At a location');
    const [main, locationId] = [await defaultId(), await stock.located()];

    expect((await act(goods, { locationId })).status).toBe(200);
    expect((await act(goods, {})).status).toBe(200);

    expect(await placesOf(goods.variantId)).toEqual({ [main]: 7, [locationId]: 2 });
    await expectPlacesToAddUp(goods.variantId);
    await kit.expectBooksToAgree(goods.variantId);
  });

  it('takes no more from a location than it holds', async () => {
    const goods = await kit.counted('Not that many there');
    const locationId = await stock.located();
    await stock.add(goods.itemId, { quantity: 2, locationId });
    const taking =
      (delta: number, at: object): Act =>
      () =>
        stock.adjust(goods.itemId, { delta, reason: 'theft_or_loss', ...at });

    const [fromIt, fromTheDefault] = [
      await refusedWithoutAWrite(taking(-3, { locationId }), goods, {}),
      await refusedWithoutAWrite(taking(-6, {}), goods, {}),
    ];

    expect([saying(fromIt), saying(fromTheDefault)]).toEqual([
      [409, 'inventory.not-enough-on-shelf'],
      [409, 'inventory.not-enough-on-shelf'],
    ]);
  });

  it.each(ACTS)('%s refuses a location that is closed, of another store or of another business', async (_name, act) => {
    const goods = await kit.counted('Not at any of these');
    const closed = await stock.located();
    await stock.closeLocation(closed);
    const foreign = [await locatedAt(a(), a().stores[1]), await locatedAt(b())];

    const answers = [saying(await refusedWithoutAWrite(act, goods, { locationId: closed }))];
    for (const locationId of foreign) answers.push(saying(await refusedWithoutAWrite(act, goods, { locationId })));

    expect(answers).toEqual([
      [409, 'inventory.location-closed'],
      [404, 'inventory.location-not-found'],
      [404, 'inventory.location-not-found'],
    ]);
  });

  it.each(ACTS)('%s needs to see locations to name one, and not to use the default', async (_name, act) => {
    const goods = await kit.counted('Named by a member');
    const locationId = await stock.located();
    await dispatching.api().asMember(a(), WITHOUT_LOCATIONS);

    const named = await refusedWithoutAWrite(act, goods, { locationId });
    const unnamed = await act(goods, {});
    await stock.asOwnerOf(a());

    expect([named.status, unnamed.status]).toEqual([403, 200]);
  });

  it.each(ACTS.slice(1))('%s behind a stopped count is refused and leaves no place', async (_name, act) => {
    const goods = await kit.counted('Stopped meanwhile');
    const locationId = await stock.located();

    const answers = await kit.whileHeld<unknown>(LOCK_LEVEL_SQL, goods.variantId, [
      () => stock.stop(goods.itemId),
      () => act(goods, { locationId }),
    ]);

    expect(answers).toMatchObject([{ value: { status: 204 } }, { value: { status: 404 } }]);
    expect(await kit.sql('SELECT 1 FROM inventory_elsewhere WHERE "variantId" = $1', [goods.variantId])).toEqual([]);
  });
});

import { PERMISSION_CATALOG, type PermissionKey } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { stockApiKit } from './stock-api-kit';
import { stockSuite } from './stock-kit';

const suite = stockSuite(908);
const kit = dispatchKit(suite);
const stock = stockApiKit(kit);

interface Rows {
  readonly variantId: string;
  readonly main: string;
  readonly depot: string;
}

interface Route {
  readonly name: string;
  readonly call: (rows: Rows) => Promise<RestAnswer>;
}

const EVERY_KEY: readonly PermissionKey[] = PERMISSION_CATALOG.map(({ key }) => key);
const KEYS: readonly PermissionKey[] = ['inventory.stock.transfer', 'inventory.locations.view'];
const UNKNOWN: Rows = { variantId: '999999992', main: '9007199254740881', depot: '9007199254740883' };

const ROUTES: readonly Route[] = [
  {
    name: 'transfer',
    call: ({ variantId, main, depot }) =>
      stock.transfer({ variantId, fromLocationId: main, toLocationId: depot, quantity: 1 }),
  },
  { name: 'consolidate', call: ({ depot }) => stock.consolidate(depot) },
];

describe('who may move stock between locations', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const b = () => suite.fixtures.b;
  let ofA = UNKNOWN;
  let ofB = UNKNOWN;

  const seeded = async (business: BusinessFixture, store: StoreFixture = business.stores[0]): Promise<Rows> => {
    await stock.asOwnerOf(business, store);
    const { variantId } = await stock.productOf('Counted');
    await stock.counted({ variantId, quantity: 5 });
    const [first] = await kit
      .api()
      .sql<{ id: string }>('SELECT id::text AS id FROM inventory_location WHERE "storeId" = $1 AND "holdsRest"', [
        store.id,
      ]);
    return { variantId, main: first?.id ?? '', depot: await stock.located() };
  };
  const refusedWithoutAWrite = async ({ call }: Route, rows: Rows, status: number): Promise<RestAnswer> => {
    const before = [await stock.writtenIn(a()), await stock.writtenIn(b())];
    const answer = await call(rows);
    expect(answer.status, answer.text).toBe(status);
    expect([await stock.writtenIn(a()), await stock.writtenIn(b())]).toEqual(before);
    return answer;
  };

  beforeAll(async () => {
    ofA = await seeded(a());
    ofB = await seeded(b());
  });

  it.each(ROUTES)('$name: refuses a caller who is not signed in', async (route) => {
    await stock.asOwnerOf(a());
    await suite.environment.adminClient.asAnonymousUser();

    await refusedWithoutAWrite(route, ofA, 403);
  });

  it.each(ROUTES.flatMap((route) => KEYS.map((key) => ({ ...route, key }))))(
    '$name: refuses a member with every key but $key',
    async ({ key, ...route }) => {
      await kit.api().asMember(
        a(),
        EVERY_KEY.filter((each) => each !== key),
      );

      await refusedWithoutAWrite(route, ofA, 403);
    },
  );

  it.each(ROUTES)('$name: takes a member who holds just its two keys', async ({ call }) => {
    const own = await seeded(a());
    await kit.api().asMember(a(), KEYS);

    expect((await call(own)).status).toBeLessThan(300);
  });

  it.each(ROUTES)('$name: refuses a member of the other store on this one', async (route) => {
    await kit.api().asMember(a(), EVERY_KEY, [a().stores[1]]);
    suite.environment.adminClient.setChannelToken(a().stores[0].channelToken);

    await refusedWithoutAWrite(route, ofA, 403);
  });

  it.each(ROUTES)("$name: finds nothing of the business's other store", async (route) => {
    await kit.api().asMember(a(), EVERY_KEY, [a().stores[1]]);

    await refusedWithoutAWrite(route, ofA, 404);
  });

  it.each(ROUTES)('$name: answers another business as for an unknown id', async (route) => {
    await stock.asOwnerOf(a());

    const foreign = await refusedWithoutAWrite(route, ofB, 404);
    const unknown = await refusedWithoutAWrite(route, UNKNOWN, 404);

    expect(foreign.body).toEqual(unknown.body);
  });

  it('finds no location of another store or business for units of its own', async () => {
    const nextDoor = await seeded(a(), a().stores[1]);
    await stock.asOwnerOf(a());

    for (const { main, depot } of [ofB, nextDoor]) {
      for (const [fromLocationId, toLocationId] of [
        [ofA.main, depot],
        [main, ofA.main],
      ]) {
        const body = { variantId: ofA.variantId, fromLocationId, toLocationId, quantity: 1 };
        const answer = await refusedWithoutAWrite({ name: 'transfer', call: () => stock.transfer(body) }, ofA, 404);
        expect(answer.body['code']).toBe('inventory.location-not-found');
      }
    }
  });
});

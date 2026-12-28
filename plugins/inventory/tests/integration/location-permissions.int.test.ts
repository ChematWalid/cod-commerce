import type { LocationView, PermissionKey } from '@cod/shared';
import type { BusinessFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { stockApiKit } from './stock-api-kit';
import { stockSuite } from './stock-kit';

const suite = stockSuite(1009);
const kit = dispatchKit(suite);
const stock = stockApiKit(kit);

interface Route {
  readonly name: string;
  readonly key: PermissionKey;
  readonly call: (locationId: string) => Promise<RestAnswer>;
}

const EVERY_KEY: readonly PermissionKey[] = [
  'inventory.stock.view',
  'inventory.stock.add',
  'inventory.stock.adjust',
  'inventory.stock.transfer',
  'inventory.locations.view',
  'inventory.locations.manage',
];
const UNKNOWN_ID = '9007199254740881';
const SHOP = { name: 'Shop', kind: 'shop', wilayaCode: '31', address: 'Rue 1', shipsFromHere: true };

const LIST: Route = { name: 'list', key: 'inventory.locations.view', call: () => stock.locations() };
const CREATE: Route = { name: 'create', key: 'inventory.locations.manage', call: () => stock.addLocation(SHOP) };
const NAMING_ONE: readonly Route[] = [
  { name: 'edit', key: 'inventory.locations.manage', call: (id) => stock.editLocation(id, { name: 'Edited' }) },
  { name: 'make default', key: 'inventory.locations.manage', call: (id) => stock.makeDefault(id) },
  { name: 'close', key: 'inventory.locations.manage', call: (id) => stock.closeLocation(id) },
  { name: 'reopen', key: 'inventory.locations.manage', call: (id) => stock.reopenLocation(id) },
];
const ROUTES: readonly Route[] = [LIST, CREATE, ...NAMING_ONE];

describe('who may see and change stock locations', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const b = () => suite.fixtures.b;
  let ofA = '';
  let ofB = '';

  const seeded = async (business: BusinessFixture): Promise<string> => {
    await stock.asOwnerOf(business);
    return stock.located();
  };
  const refusedWithoutAWrite = async (route: Route, id: string, status: number): Promise<RestAnswer> => {
    const before = [await stock.writtenIn(a()), await stock.writtenIn(b())];
    const answer = await route.call(id);
    expect(answer.status, answer.text).toBe(status);
    expect([await stock.writtenIn(a()), await stock.writtenIn(b())]).toEqual(before);
    return answer;
  };
  const activityOf = (locationId: string) =>
    kit.api().sql<{ action: string; storeId: string; diff: unknown }>(
      `SELECT action, "storeId"::text AS "storeId", diff FROM activity_log WHERE "entityType" = 'stock-location'
         AND "entityId" = $1 ORDER BY "createdAt", id`,
      [locationId],
    );

  beforeAll(async () => {
    ofA = await seeded(a());
    ofB = await seeded(b());
  });

  it.each(ROUTES)('$name: refuses a caller who is not signed in', async (route) => {
    await stock.asOwnerOf(a());
    await suite.environment.adminClient.asAnonymousUser();

    await refusedWithoutAWrite(route, ofA, 403);
  });

  it.each(ROUTES)('$name: refuses a member with every other key', async (route) => {
    await kit.api().asMember(
      a(),
      EVERY_KEY.filter((key) => key !== route.key),
    );

    await refusedWithoutAWrite(route, ofA, 403);
  });

  it.each(ROUTES)('$name: takes a member who holds just its key', async (route) => {
    const own = await seeded(a());
    await kit.api().asMember(a(), [route.key]);

    expect((await route.call(own)).status).toBeLessThan(300);
    await stock.asOwnerOf(a());
    const [first] = (await stock.locations()).body['locations'] as LocationView[];
    await stock.makeDefault(first?.id ?? '');
  });

  it.each(ROUTES)('$name: refuses a member of the other store on this one', async (route) => {
    await kit.api().asMember(a(), EVERY_KEY, [a().stores[1]]);
    suite.environment.adminClient.setChannelToken(a().stores[0].channelToken);

    await refusedWithoutAWrite(route, ofA, 403);
  });

  it.each(NAMING_ONE)("$name: finds nothing of the business's other store", async (route) => {
    await kit.api().asMember(a(), EVERY_KEY, [a().stores[1]]);

    const answer = await refusedWithoutAWrite(route, ofA, 404);

    expect(answer.body['code']).toBe('inventory.location-not-found');
  });

  it.each(NAMING_ONE)('$name: answers another business as for an unknown id', async (route) => {
    await stock.asOwnerOf(a());

    const foreign = await refusedWithoutAWrite(route, ofB, 404);
    const unknown = await route.call(UNKNOWN_ID);

    expect(foreign.body).toEqual(unknown.body);
  });

  it('lists nothing of the other store or business, and no figure of the stock it holds', async () => {
    await kit.api().asMember(a(), ['inventory.locations.view'], [a().stores[1]]);

    const locations = (await stock.locations()).body['locations'] as LocationView[];

    expect(locations).toHaveLength(1);
    expect(locations.map(({ id }) => id)).not.toContain(ofA);
    expect(Object.keys(locations[0] ?? {}).sort()).toEqual(
      ['address', 'holdsRest', 'id', 'isDefault', 'isOpen', 'kind', 'name', 'shipsFromHere', 'wilayaCode'].sort(),
    );
  });

  it('writes one activity entry per change, and none for a refused or an empty one', async () => {
    await stock.asOwnerOf(a());
    const id = await stock.located(SHOP);
    const first = ((await stock.locations()).body['locations'] as LocationView[])[0]?.id ?? '';
    const statuses = [
      await stock.editLocation(id, { name: 'Shop', address: 'Rue 2' }),
      await stock.editLocation(id, { address: 'Rue 2' }),
      await stock.makeDefault(id),
      await stock.closeLocation(id),
      await stock.editLocation(id, { shipsFromHere: false }),
      await stock.makeDefault(first),
      await stock.closeLocation(id),
      await stock.makeDefault(id),
      await stock.reopenLocation(id),
    ].map(({ status }) => status);

    expect(statuses).toEqual([204, 204, 204, 409, 409, 204, 204, 409, 204]);
    const storeId = a().stores[0].id;
    expect(await activityOf(id)).toEqual([
      { action: 'inventory.location.created', storeId, diff: { name: 'Shop' } },
      { action: 'inventory.location.updated', storeId, diff: { name: 'Shop', changedFields: ['address'] } },
      { action: 'inventory.location.default-changed', storeId, diff: { name: 'Shop' } },
      { action: 'inventory.location.closed', storeId, diff: { name: 'Shop' } },
      { action: 'inventory.location.reopened', storeId, diff: { name: 'Shop' } },
    ]);
  });

  it('never closes the location that holds the rest, and says why', async () => {
    await stock.asOwnerOf(a());
    const first = ((await stock.locations()).body['locations'] as LocationView[]).find(({ holdsRest }) => holdsRest);

    const answer = await stock.closeLocation(first?.id ?? '');

    expect([answer.status, answer.body['code']]).toEqual([409, 'inventory.location-holds-rest']);
  });

  it.each([
    ['an unknown field', { ...SHOP, isDefault: true }],
    ['a wilaya that does not exist', { ...SHOP, wilayaCode: '99' }],
  ])('refuses a location with %s', async (_case, body) => {
    await stock.asOwnerOf(a());

    await refusedWithoutAWrite({ ...CREATE, call: () => stock.addLocation(body) }, ofA, 422);
  });
});

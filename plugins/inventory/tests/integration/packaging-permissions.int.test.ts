import { type PackagingView, PERMISSION_CATALOG, type PermissionKey } from '@cod/shared';
import { type BusinessFixture, withoutGenerated } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { stockApiKit } from './stock-api-kit';
import { stockSuite } from './stock-kit';

const suite = stockSuite(1021);
const kit = dispatchKit(suite);
const stock = stockApiKit(kit);

interface Route {
  readonly name: string;
  readonly keys: readonly [PermissionKey, ...PermissionKey[]];
  readonly call: (packagingId: string) => Promise<RestAnswer>;
}

const EVERY_KEY: readonly PermissionKey[] = PERMISSION_CATALOG.map(({ key }) => key);
const UNKNOWN_ID = '9007199254740881';
const EDIT = 'inventory.packaging.edit';
const ADJUST = 'inventory.packaging.adjust';
const SET_PRICE = 'inventory.buy-prices.edit';

const LIST: Route = { name: 'list', keys: ['inventory.packaging.view'], call: () => stock.packagings() };
const CREATING: readonly Route[] = [
  { name: 'create', keys: [EDIT], call: () => stock.addPackaging({ name: 'Bag' }) },
  {
    name: 'create with a first count',
    keys: [EDIT, ADJUST],
    call: () => stock.addPackaging({ name: 'Bag', quantity: 1 }),
  },
  { name: 'create with a price', keys: [EDIT, SET_PRICE], call: () => stock.addPackaging({ name: 'Bag', price: 9 }) },
];
const NAMING_ONE: readonly Route[] = [
  { name: 'edit', keys: [EDIT], call: (id) => stock.editPackaging(id, { lowQuantity: 2 }) },
  { name: 'edit the price', keys: [EDIT, SET_PRICE], call: (id) => stock.editPackaging(id, { price: 70 }) },
  { name: 'adjust', keys: [ADJUST], call: (id) => stock.adjustPackaging(id, { delta: 1, reason: 'correction' }) },
];
const ROUTES: readonly Route[] = [LIST, ...CREATING, ...NAMING_ONE];
const KEY_BY_KEY = ROUTES.flatMap((route) => route.keys.map((key) => ({ ...route, missing: key })));

describe('who may see and change packaging', { timeout: TEST_TIMEOUT_MS }, () => {
  const a = () => suite.fixtures.a;
  const b = () => suite.fixtures.b;
  let ofA = '';
  let ofB = '';

  const seeded = async (business: BusinessFixture): Promise<string> => {
    await stock.asOwnerOf(business);
    return stock.packaged();
  };
  const refusedWithoutAWrite = async (route: Route, id: string, status: number): Promise<RestAnswer> => {
    const before = [await stock.writtenIn(a()), await stock.writtenIn(b())];
    const answer = await route.call(id);
    expect(answer.status, answer.text).toBe(status);
    expect([await stock.writtenIn(a()), await stock.writtenIn(b())]).toEqual(before);
    return answer;
  };
  const listed = async (): Promise<readonly PackagingView[]> =>
    (await stock.packagings()).body['packages'] as PackagingView[];
  const activityOf = (id: string) =>
    kit
      .api()
      .sql<{ action: string; diff: unknown }>(
        `SELECT action, diff FROM activity_log WHERE "entityType" = 'packaging' AND "entityId" = $1 ORDER BY "createdAt", id`,
        [id],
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

  it.each(KEY_BY_KEY)('$name: refuses a member with every key but $missing', async ({ missing, ...route }) => {
    await kit.api().asMember(
      a(),
      EVERY_KEY.filter((key) => key !== missing),
    );

    await refusedWithoutAWrite(route, ofA, 403);
  });

  it.each(ROUTES)('$name: takes a member who holds just its keys', async (route) => {
    const own = await seeded(a());
    await kit.api().asMember(a(), [...route.keys]);

    const answer = await route.call(own);

    expect(answer.status, answer.text).toBeLessThan(300);
  });

  it.each(ROUTES)('$name: refuses a member of the other store on this one', async (route) => {
    await kit.api().asMember(a(), EVERY_KEY, [a().stores[1]]);
    suite.environment.adminClient.setChannelToken(a().stores[0].channelToken);

    await refusedWithoutAWrite(route, ofA, 403);
  });

  it.each(NAMING_ONE)("$name: finds nothing of the business's other store", async (route) => {
    await kit.api().asMember(a(), EVERY_KEY, [a().stores[1]]);

    const answer = await refusedWithoutAWrite(route, ofA, 404);

    expect(answer.body['code']).toBe('inventory.packaging-not-found');
  });

  it.each(NAMING_ONE)('$name: answers another business as for an unknown id', async (route) => {
    await stock.asOwnerOf(a());

    const foreign = await refusedWithoutAWrite(route, ofB, 404);

    expect(foreign.body).toEqual((await route.call(UNKNOWN_ID)).body);
  });

  it('lists only its own store, with no price in the answer for who may not see one', async () => {
    await kit.api().asMember(a(), ['inventory.packaging.view'], [a().stores[1]]);
    const ofOtherStore = await listed();
    await kit.api().asMember(a(), ['inventory.packaging.view']);
    const answer = await stock.packagings();
    await kit.api().asMember(a(), ['inventory.packaging.view', 'inventory.buy-prices']);

    expect(ofOtherStore).toEqual([]);
    expect(answer.text).not.toMatch(/price/i);
    expect((await listed()).find(({ id }) => id === ofA)).toMatchObject({ available: 10, damaged: 0, price: 50 });
    expect((await listed()).map(({ id }) => id)).not.toContain(ofB);
  });

  it('links products of its own store only, and tells none of the others', async () => {
    await stock.asOwnerOf(b());
    const { productId: foreign } = await stock.productOf('Of B');
    await stock.asOwnerOf(a());
    const { productId: own } = await stock.productOf('Of A');
    const id = await stock.packaged({ productIds: [own] });

    const refused = await stock.editPackaging(id, { productIds: [own, foreign] });

    expect([refused.status, refused.body['code']]).toEqual([404, 'inventory.packaging-product-not-found']);
    expect((await listed()).find((each) => each.id === id)?.products).toEqual([{ id: own, name: 'Of A' }]);
  });

  it('writes one activity entry per act, without the price', async () => {
    await stock.asOwnerOf(a());
    const id = await stock.packaged();
    await stock.editPackaging(id, { price: 4321 });
    await stock.adjustPackaging(id, { delta: -2, reason: 'damaged' });
    await stock.editPackaging(id, { isArchived: true });

    const entries = await activityOf(id);

    expect(entries).toEqual([
      { action: 'inventory.packaging.created', diff: { name: 'Small box' } },
      { action: 'inventory.packaging.updated', diff: { name: 'Small box', changedFields: ['price'] } },
      { action: 'inventory.packaging.adjusted', diff: { name: 'Small box', reason: 'damaged' } },
      { action: 'inventory.packaging.archived', diff: { name: 'Small box' } },
    ]);
    expect(withoutGenerated(JSON.stringify(entries))).not.toContain('4321');
  });
});

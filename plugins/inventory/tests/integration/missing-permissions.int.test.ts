import { PERMISSION_CATALOG, type PermissionKey, toSnowflake } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { type MissingUnits, missingUnitsKit, type Settlement } from './missing-units-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { returnStockKit } from './return-stock-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(899);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const goods = orderStockKit(suite, dispatching, orders);
const returns = returnStockKit(suite, dispatching, goods);
const kit = { ...goods, ...returns, ...missingUnitsKit(dispatching, goods, returns) };
const { stock } = kit;
const reads = stockReadsKit(dispatching);

const EVERY_KEY: readonly PermissionKey[] = PERMISSION_CATALOG.map(({ key }) => key);
const [VIEW, SETTLE, LOCATIONS] = [
  'inventory.missing.view',
  'inventory.missing.settle',
  'inventory.locations.view',
] as const satisfies readonly PermissionKey[];
const UNKNOWN_ID = '9007199254740909';
const without = (key: PermissionKey) => EVERY_KEY.filter((each) => each !== key);

describe('who sees and settles missing units', { timeout: TEST_TIMEOUT_MS }, () => {
  const { a, b } = kit;
  let units: MissingUnits;

  const refusedWithoutAWrite = async (status: number, ask = () => kit.ask(units.id)): Promise<RestAnswer> => {
    const before = [await stock.writtenIn(a()), await stock.writtenIn(b())];
    const answer = await ask();
    expect(answer.status, answer.text).toBe(status);
    expect([await stock.writtenIn(a()), await stock.writtenIn(b())]).toEqual(before);
    return answer;
  };
  const listOf = (store: StoreFixture) => reads.ask('/inventory/missing', { storeIds: store.id });
  const askIn =
    (store: StoreFixture, change: Settlement = {}) =>
    () =>
      kit.ask(units.id, { storeId: toSnowflake(store.id), ...change });
  const signedInAt = (business: BusinessFixture, store: StoreFixture) =>
    dispatching.api().asMember(business, EVERY_KEY, [store]);

  beforeAll(async () => {
    await stock.asOwnerOf(a());
    units = await kit.missingAfter('Whose');
  });

  it('refuses a caller who is not signed in', async () => {
    await suite.environment.adminClient.asAnonymousUser();

    expect((await listOf(a().stores[0])).status).toBe(403);
    await refusedWithoutAWrite(403);
  });

  it.each([VIEW, SETTLE])('refuses to settle for a member with every key but %s', async (key) => {
    await dispatching.api().asMember(a(), without(key));

    await refusedWithoutAWrite(403);
    await refusedWithoutAWrite(403, askIn(a().stores[0]));
  });

  it('lists for a member with just its key, and refuses one with every other', async () => {
    await dispatching.api().asMember(a(), [VIEW]);
    const listed = await listOf(a().stores[0]);
    await dispatching.api().asMember(a(), without(VIEW));

    expect([listed.status, (await listOf(a().stores[0])).status]).toEqual([200, 403]);
  });

  it('lets a location be named only by a member who sees locations', async () => {
    await stock.asOwnerOf(a());
    const shop = await stock.located({ name: 'Shop' });
    await dispatching.api().asMember(a(), without(LOCATIONS));

    await refusedWithoutAWrite(403, () => kit.ask(units.id, { locationId: shop }));
    await refusedWithoutAWrite(403, askIn(a().stores[0], { locationId: shop }));
  });

  it("finds nothing of the business's other store, and lists that one only", async () => {
    await signedInAt(a(), a().stores[1]);

    await refusedWithoutAWrite(404);
    await refusedWithoutAWrite(403, askIn(a().stores[0]));
    expect((await listOf(a().stores[0])).status).toBe(403);
    expect((await reads.missing()).items).toEqual([]);
  });

  it('refuses a member of the other store on this one', async () => {
    await signedInAt(a(), a().stores[1]);
    suite.environment.adminClient.setChannelToken(a().stores[0].channelToken);

    await refusedWithoutAWrite(403);
  });

  it('answers another business as for an unknown id, and lists it nothing', async () => {
    await stock.asOwnerOf(b());

    const foreign = await refusedWithoutAWrite(404);
    const unknown = await refusedWithoutAWrite(404, () => kit.ask(UNKNOWN_ID));

    await refusedWithoutAWrite(403, askIn(a().stores[0]));
    expect(foreign.body).toEqual(unknown.body);
    expect(await reads.missing()).toMatchObject({ totals: [], items: [] });
    expect((await listOf(a().stores[0])).status).toBe(403);
  });

  it('reaches an archived store, marked as one, when its id is named, and only for its own members', async () => {
    const [first, second] = a().stores;
    const ofSecond = await dispatching.api().member(a(), EVERY_KEY, [second]);
    await kit.whileArchived(first, async () => {
      await dispatching.api().team.signIn(ofSecond, second);
      const unseen = await reads.missing();
      await refusedWithoutAWrite(403, askIn(first));
      await stock.asOwnerOf(b());
      await refusedWithoutAWrite(403, askIn(first));
      await stock.asOwnerOf(a(), second);
      const { items, storeCount } = await reads.missing();
      await refusedWithoutAWrite(404);
      const settled = await askIn(first)();

      expect([unseen.items, unseen.storeCount, storeCount]).toEqual([[], 1, 2]);
      expect(items).toMatchObject([{ id: units.id, storeId: first.id, isStoreArchived: true, maySettle: true }]);
      expect([settled.status, settled.body]).toEqual([200, { id: units.id, missing: 1, writtenOff: 0 }]);
    });
  });

  it('settles for a member with just the two keys', async () => {
    await dispatching.api().asMember(a(), [VIEW, SETTLE]);

    expect(await kit.settled(units.id, { seen: 1 })).toEqual({ id: units.id, missing: 0, writtenOff: 0 });
  });
});

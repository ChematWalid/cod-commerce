import { PERMISSION_CATALOG, type PermissionKey } from '@cod/shared';
import { beforeAll, describe, expect, it } from 'vitest';
import { type RestAnswer, TEST_TIMEOUT_MS } from '../../../carriers/tests/integration/carriers-kit';
import { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';
import { orderEditKit } from '../../../order-ops/tests/integration/order-edit-kit';
import { orderStockKit, orderStockSuite } from './order-stock-kit';
import { stockApiKit } from './stock-api-kit';
import { stockReadsKit } from './stock-reads-kit';

const suite = orderStockSuite(888);
const orders = orderEditKit(suite);
const dispatching = dispatchKit(suite, orders);
const kit = orderStockKit(suite, dispatching, orders);
const stock = stockApiKit(dispatching);
const reads = stockReadsKit(dispatching);

const EVERY_KEY: readonly PermissionKey[] = PERMISSION_CATALOG.map(({ key }) => key);
const [VIEW, EDIT] = ['inventory.buy-prices', 'inventory.buy-prices.edit'] as const;
const UNKNOWN_VARIANT = '999999993';
const without = (key: PermissionKey) => EVERY_KEY.filter((each) => each !== key);

describe('who sees and completes orders without a buy price', { timeout: TEST_TIMEOUT_MS }, () => {
  const { a, b } = kit;
  const asMember = (keys: readonly PermissionKey[], store = a().stores[0]) =>
    dispatching.api().asMember(a(), keys, [store]);
  let variantId = '';
  let packagingId = '';

  const fill = (id = variantId) => stock.fillCosts({ variantId: id, unitCost: 700, seen: 1 });
  const fillBox = () => stock.fillCosts({ packagingId, unitCost: 40, seen: 1 });
  const fillIn = (storeId: string) => stock.fillCosts({ variantId, unitCost: 700, seen: 1, storeId });
  const listed = () => reads.ask('/inventory/order-costs/missing', { storeIds: a().stores[0].id });
  const pricesKept = () => kit.sql('SELECT "movementId", "unitCost" FROM goods_move ORDER BY "movementId"');
  const refused = async (status: number, ask: () => Promise<RestAnswer> = fill): Promise<RestAnswer> => {
    const before = [await pricesKept(), await stock.writtenIn(a()), await stock.writtenIn(b())];
    const answer = await ask();
    expect(answer.status, answer.text).toBe(status);
    expect([await pricesKept(), await stock.writtenIn(a()), await stock.writtenIn(b())]).toEqual(before);
    return answer;
  };

  beforeAll(async () => {
    await stock.asOwnerOf(a());
    variantId = (await kit.counted('Whose price', { price: null })).variantId;
    const order = await kit.ordered(variantId, 1);
    await kit.handed(order);
    await kit.consume(order);
    packagingId = await stock.packaged({ name: 'Whose box', price: undefined });
    const lost = await stock.adjustPackaging(packagingId, { delta: -1, reason: 'theft_or_loss' });
    expect(lost.status, lost.text).toBe(204);
  });

  it('refuses a caller who is not signed in', async () => {
    await suite.environment.adminClient.asAnonymousUser();

    expect((await listed()).status).toBe(403);
    await refused(403);
  });

  it.each([VIEW, EDIT])('refuses to fill for a member with every key but %s', async (key) => {
    await asMember(without(key));

    await refused(403);
    await refused(403, fillBox);
    await refused(403, () => fillIn(a().stores[0].id));
  });

  it('lists for a member with just its key, and refuses one with every other', async () => {
    await asMember([VIEW]);
    const own = await listed();
    await asMember(without(VIEW));

    expect([own.status, (await listed()).status]).toEqual([200, 403]);
  });

  it("finds nothing of the business's other store, and lists that one only", async () => {
    await asMember(EVERY_KEY, a().stores[1]);

    await refused(404);
    await refused(404, fillBox);
    await refused(403, () => fillIn(a().stores[0].id));
    expect((await listed()).status).toBe(403);
    expect(await reads.missingCosts()).toMatchObject({ items: [], packagings: [] });
  });

  it('answers another business as for an unknown variant, and lists it nothing', async () => {
    await stock.asOwnerOf(b());

    const foreign = await refused(404);
    const unknown = await refused(404, () => fill(UNKNOWN_VARIANT));

    await refused(404, fillBox);
    await refused(403, () => fillIn(a().stores[0].id));

    expect(foreign.body).toEqual(unknown.body);
    expect((await listed()).status).toBe(403);
    expect(await reads.missingCosts()).toMatchObject({ items: [], packagings: [] });
  });

  it('tells a member who may only see the prices that they fill in none', async () => {
    await asMember([VIEW]);

    const { items, packagings } = await reads.missingCosts();

    expect([...items, ...packagings].map(({ mayFill }) => mayFill)).toEqual([false, false]);
  });

  it('fills for a member with just the two keys', async () => {
    await asMember([VIEW, EDIT]);

    expect([(await fill()).status, (await fillBox()).status]).toEqual([204, 204]);
  });
});

import { MemberThrottle, RATE_LIMIT_POLICIES } from '@cod/plugin-rate-limit';
import {
  BUILT_IN_ROLES,
  type BuiltInRoleKey,
  type CostProductsView,
  FINANCE_ERROR_CODES as C,
  type PermissionKey,
  PRODUCT_SEARCH_MAX,
  TIES_TO_A_PRODUCT,
} from '@cod/shared';
import { beforeAll, describe, expect, it, vi } from 'vitest';
import { costsKit, idOf, today } from './costs-kit';
import { financeApiKit } from './finance-api-kit';
import { EVERY_KEY, refusalsKit } from './refusals-kit';

const kit = financeApiKit(856);
const { a, b, store, costProducts } = kit;
const { productIn, deleteProduct, rent } = costsKit(kit);
const { anonymously } = refusalsKit(kit);

const BUDGET = 'finance-product-search-actor';
const keysOf = (role: BuiltInRoleKey): readonly PermissionKey[] =>
  BUILT_IN_ROLES.find(({ key }) => key === role)?.permissions ?? [];
const found = async (query: Readonly<Record<string, string>> = {}): Promise<CostProductsView> => {
  const answer = await costProducts({ limit: '100', ...query });
  expect(answer.status, answer.text).toBe(200);
  return answer.body as CostProductsView;
};
const namesFor = async (q: string): Promise<readonly string[]> => (await found({ q })).rows.map(({ name }) => name);

let watch: string;
let draft: string;
let inSecondStore: string;

beforeAll(async () => {
  await productIn(b(), b().stores[0], { title: 'Watch of B' });
  watch = await productIn(a(), a().stores[0], { title: 'Steel Watch 50%' });
  draft = await productIn(a(), a().stores[0], { title: 'ساعة يد_رجالية', status: 'draft' });
  await deleteProduct(await productIn(a(), a().stores[0], { title: 'Watch no longer sold' }));
  inSecondStore = await productIn(a(), a().stores[1], { title: 'Sport watch' });
  await store().asOwner(a());
});

describe('what the search for the product of a cost answers', () => {
  it('is the id, name and store of the products of every store, drafts too, newest first, and nothing else', async () => {
    const { rows, nextCursor } = await found();

    expect(rows).toEqual([
      { id: inSecondStore, name: 'Sport watch', storeId: a().stores[1].id },
      { id: draft, name: 'ساعة يد_رجالية', storeId: a().stores[0].id },
      { id: watch, name: 'Steel Watch 50%', storeId: a().stores[0].id },
    ]);
    expect(nextCursor).toBeNull();
  });

  it.each([
    ['part of a name in any case', 'WATCH', ['Sport watch', 'Steel Watch 50%']],
    ['Arabic', 'ساعة', ['ساعة يد_رجالية']],
    ['a percent sign as itself', '%', ['Steel Watch 50%']],
    ['an underscore as itself', '_', ['ساعة يد_رجالية']],
    ['a backslash as itself', '\\', []],
    ['a quote', `'; DROP TABLE product; --`, []],
    ['only blanks', '   ', ['Sport watch', 'ساعة يد_رجالية', 'Steel Watch 50%']],
    ['a deleted product', 'no longer', []],
    ["another business's product", 'of B', []],
  ])('reads %s', async (_case, q, names) => {
    expect(await namesFor(q)).toEqual(names);
  });

  it('keeps to one store, and goes on after the last one shown', async () => {
    const ofStore = await found({ storeId: a().stores[1].id });
    const first = await found({ limit: '2' });
    const second = await found({ limit: '2', cursor: first.nextCursor ?? '' });

    expect(ofStore.rows.map(({ id }) => id)).toEqual([inSecondStore]);
    expect([first, second].map(({ rows }) => rows.map(({ id }) => id))).toEqual([[inSecondStore, draft], [watch]]);
    expect(second.nextCursor).toBeNull();
  });

  it.each([
    ['too long a text', { q: 'x'.repeat(PRODUCT_SEARCH_MAX + 1) }],
    ['a control character', { q: 'a\u0000b' }],
    ['a field it does not know', { price: '1' }],
    ['a store that is no id', { storeId: 'first' }],
    ['a cursor of its own making', { cursor: 'abc' }],
    ['too long a page', { limit: '101' }],
  ])('refuses %s', async (_case, query) => {
    const { status, body } = await costProducts(query);

    expect([status, body]).toEqual([422, expect.objectContaining({ code: C.INVALID_INPUT })]);
  });

  it("answers another business's store as an unknown one", async () => {
    const [theirs, unknown] = [
      await costProducts({ storeId: b().stores[0].id }),
      await costProducts({ storeId: '9007199254740883' }),
    ];

    expect([theirs.status, theirs.body]).toEqual([404, expect.objectContaining({ code: C.STORE_NOT_FOUND })]);
    expect(unknown.body).toEqual(theirs.body);
  });

  it('leaves out the products of an archived store', async () => {
    const [{ id }] = [a().stores[1]];
    await kit.sql(`UPDATE store SET status = 'archived' WHERE id = $1`, [id]);

    const shown = (await found()).rows.map((row) => row.storeId);

    await kit.sql(`UPDATE store SET status = 'active' WHERE id = $1`, [id]);
    expect(shown).not.toContain(id);
  });
});

describe('who may search for the product of a cost', () => {
  it.each<readonly [string, readonly PermissionKey[], number]>([
    ...TIES_TO_A_PRODUCT.map((key) => [key, [key], 200] as const),
    ['every other finance key', EVERY_KEY.filter((key) => !TIES_TO_A_PRODUCT.some((one) => one === key)), 403],
    ['the key of the product list', ['catalog.products.view'], 403],
    ['the built-in Accountant', keysOf('accountant'), 200],
    ['the built-in Manager', keysOf('manager'), 200],
    ['the built-in Order manager', keysOf('order-manager'), 403],
    ['the built-in Inventory manager', keysOf('inventory-manager'), 403],
    ['the built-in Order tracker', keysOf('order-tracker'), 403],
    ['the built-in Store manager', keysOf('store-manager'), 403],
  ])('%s', async (_who, keys, status) => {
    await store().signInAsMember(a(), keys);

    const answer = await costProducts();

    expect(answer.status, answer.text).toBe(status);
    if (status === 403) expect(answer.text).not.toMatch(/watch/i);
  });

  it('is nobody who is not signed in', async () => {
    await anonymously();

    expect((await costProducts()).status).toBe(403);
  });

  it('is nobody who works in one store of two', async () => {
    await store().signInAsMember(a(), EVERY_KEY, [a().stores[0]]);

    const answer = await costProducts({ storeId: a().stores[0].id });

    expect(answer.status).toBe(403);
    expect(answer.text).not.toMatch(/watch/i);
  });

  it('lets the Accountant tie a cost and ad spend to a product, and list its ads', async () => {
    await store().signInAsMember(a(), keysOf('accountant'));
    const [product] = (await found({ q: 'steel' })).rows;
    const tied = { storeId: product?.storeId, productId: product?.id };

    const cost = await kit.addExpense(rent(tied));
    const ads = await kit.adsOfProduct(product?.id ?? '');
    const spend = await kit.recordAdSpend({
      ...{ platform: 'meta', currency: 'DZD', amount: 5, spentOn: today(), ...tied },
    });

    expect([idOf(cost), idOf(spend)]).toEqual([expect.any(String), expect.any(String)]);
    expect([ads.status, ads.body]).toEqual([200, { rows: [], hasMore: false }]);
  });
});

it('spends one budget of each member, and refuses who asks too often', async () => {
  await store().signInAsMember(a(), ['finance.expenses.add']);
  const spend = vi.spyOn(kit.app().get(MemberThrottle), 'spend');
  const burst = RATE_LIMIT_POLICIES[BUDGET].capacity * 2;

  const statuses = (await Promise.all(Array.from({ length: burst }, () => costProducts()))).map(({ status }) => status);

  const policies = new Set(spend.mock.calls.map(([policy]) => policy));
  spend.mockRestore();
  expect(policies).toEqual(new Set([BUDGET]));
  expect(new Set(statuses)).toEqual(new Set([200, 429]));
  await store().asOwner(a());
  expect((await costProducts()).status).toBe(200);
});

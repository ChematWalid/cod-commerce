import { type PermissionKey, type ProductProfitsView } from '@cod/shared';
import type { StoreRestAnswer } from '@cod/testing';
import { beforeAll, describe, expect, it } from 'vitest';
import { refusalOf } from '../../../finance/tests/integration/collections-kit';
import { costsKit } from '../../../finance/tests/integration/costs-kit';
import { BUY_PRICES, EVERY_KEY, refusalsKit } from '../../../finance/tests/integration/refusals-kit';
import { DECEMBER, profitKit } from './profit-kit';
import { type Query, viewsHttpKit } from './views-http-kit';

const kit = profitKit(1018);
const { a, b, placed, sql, store } = kit;
const { productIn } = costsKit(kit);
const { anonymously, without, refusedWithoutAWrite } = refusalsKit(kit);
const { askProducts, askWilayas, askAds, products } = viewsHttpKit(kit);

const VIEW: PermissionKey = 'finance.profit.view';
const DAY = '2026-12-10T10:00:00Z';
const DELIVERED = `status = 'Delivered', "dispatchedAt" = "createdAt", "deliveredAt" = '${DAY}'`;
const MONEY = [
  ...['profit', 'perDelivered', 'incomplete', 'profitBeforeAds', 'withoutOrder'],
  ...['profitAfterAds', 'adCost', 'costPerOrder', 'breakEven'],
];
const own: string[] = [];
let foreign = '';

const ROUTES: readonly (readonly [string, (query?: Query) => Promise<StoreRestAnswer>])[] = [
  ['products', (query = DECEMBER) => askProducts(query)],
  ['wilayas of a product', (query = DECEMBER) => askWilayas(own[0] ?? '', query)],
  ['ads of a product', (query = DECEMBER) => askAds(own[0] ?? '', query)],
];

beforeAll(async () => {
  foreign = await productIn(b(), b().stores[0]);
  for (let made = 0; made < 3; made += 1) {
    const productId = await productIn(a(), a().stores[0]);
    own.push(productId);
    const orderId = await placed(a(), { at: DAY, unitCost: 700 + made, set: DELIVERED });
    await sql('UPDATE cod_order_item SET "productId" = $2 WHERE "codOrderId" = $1', [orderId, productId]);
  }
});

describe.each(ROUTES)('the %s', (_name, ask) => {
  it('refuse a caller who is not signed in, without the key, or with it on one store of two', async () => {
    await anonymously();
    await refusedWithoutAWrite(() => ask(), 403);
    await without(VIEW);
    await refusedWithoutAWrite(() => ask(), 403);
    await store().signInAsMember(a(), EVERY_KEY, [a().stores[0]]);
    await refusedWithoutAWrite(() => ask(), 403);
  });

  it('hold no profit, cost or break-even without the key of buy prices, and the same whatever those are', async () => {
    await store().signInAsMember(a(), [VIEW]);
    const before = await ask();
    await sql('UPDATE goods_out SET "unitCost" = 9000 - "unitCost" WHERE "businessId" = $1', [a().businessId]);
    const after = await ask();
    await sql('UPDATE goods_out SET "unitCost" = 9000 - "unitCost" WHERE "businessId" = $1', [a().businessId]);

    expect(before.status, before.text).toBe(200);
    expect(MONEY.filter((field) => before.text.includes(`"${field}"`))).toEqual([]);
    expect(after.text).toBe(before.text);
  });

  it('are shown whole with both keys', async () => {
    await store().signInAsMember(a(), [VIEW, BUY_PRICES]);

    expect((await ask()).text).toMatch(/"(profit|profitBeforeAds|profitAfterAds)":/);
  });

  it("do not find another business's store, and refuse days that are no range", async () => {
    await store().asOwner(a());

    expect(refusalOf(await ask({ ...DECEMBER, storeId: b().stores[0].id }))).toEqual([404, 'finance.store-not-found']);
    expect(refusalOf(await ask({ from: '2026-12-31', to: '2026-12-30' }))).toEqual([422, 'finance.invalid-input']);
  });
});

describe('what tells a profit', () => {
  const telling: readonly (readonly [string, () => Promise<StoreRestAnswer>])[] = [
    ['products sorted by profit', () => askProducts({ ...DECEMBER, sort: 'profit' })],
    ['products that lose money', () => askProducts({ ...DECEMBER, view: 'losing' })],
    ['products with the shared costs', () => askProducts({ ...DECEMBER, spread: 'true' })],
    ['wilayas sorted by profit', () => askWilayas(own[0] ?? '', { ...DECEMBER, sort: 'profit' })],
  ];

  it.each(telling)('is refused without the key of buy prices: %s', async (_what, ask) => {
    await without(BUY_PRICES);
    await refusedWithoutAWrite(ask, 403);
    await store().signInAsMember(a(), [VIEW, BUY_PRICES]);

    expect((await ask()).status).toBe(200);
  });
});

describe('a product', () => {
  it.each(['wilayas', 'ads'] as const)('of another business, or none, has no %s', async (view) => {
    const ask = view === 'ads' ? askAds : askWilayas;
    await store().asOwner(a());

    for (const id of [foreign, '2147483601', 'shirt']) {
      expect(refusalOf(await ask(id, DECEMBER))).toEqual([404, 'finance.product-not-found']);
    }
  });

  it('is listed by name, once over all pages, and for its own business only', async () => {
    await store().asOwner(a());
    const seen: ProductProfitsView['rows'][number][] = [];
    let cursor: string | null = null;
    do {
      const page: ProductProfitsView = await products({
        ...{ ...DECEMBER, limit: '1', sort: 'profit' },
        ...(cursor === null ? {} : { cursor }),
      });
      seen.push(...page.rows);
      cursor = page.nextCursor;
    } while (cursor !== null);
    await store().asOwner(b());

    expect(seen.map(({ productId }) => productId)).toEqual(own);
    expect(new Set(seen.map(({ name }) => name))).toEqual(new Set([`Product of ${a().stores[0].id}`]));
    expect((await products(DECEMBER)).rows).toEqual([]);
  });

  it('is refused a cursor that is none', async () => {
    await store().asOwner(a());

    expect(refusalOf(await askProducts({ ...DECEMBER, cursor: 'bm90IG9uZQ' }))).toEqual([422, 'finance.invalid-input']);
  });

  it('is refused a cursor made for another sort', async () => {
    await store().asOwner(a());
    const { nextCursor: cursor } = await products({ ...DECEMBER, limit: '1', sort: 'profit' });
    const asked = { ...DECEMBER, limit: '1', cursor: String(cursor) };

    expect(refusalOf(await askProducts({ ...asked, sort: 'collected' }))).toEqual([422, 'finance.invalid-input']);
    expect((await askProducts({ ...asked, sort: 'profit' })).status).toBe(200);
  });
});

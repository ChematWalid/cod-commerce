import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { CATALOG_ERROR_CODES } from '@cod/shared';
import { failureOf } from '@cod/testing';
import { type ID, ListQueryBuilder } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VendureProductPages } from '../../infrastructure/vendure-product-pages';
import { catalogSuite, rawId } from './catalog-kit';
import { CatalogReadProbePlugin } from './catalog-read-probe';
import { scopeOf, SoldOutKit } from './sold-out-kit';

const suite = catalogSuite(1020, {
  plugins: [RbacPlugin, CatalogReadProbePlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const stock = new SoldOutKit(suite);
const SIZES = [{ name: 'Size', values: ['S', 'M', 'L'] }];
const STOP = `mutation { stopCatalogSoldOutOrders(input: {}) { changed { productId } } }`;

const PRODUCTS_ELSEWHERE_SQL = `
  WITH made AS (INSERT INTO product (enabled) SELECT true FROM generate_series(1, 3000) RETURNING id),
    listed AS (INSERT INTO product_channels_channel ("productId", "channelId") SELECT id, $1::int FROM made)
  INSERT INTO product_variant ("productId", sku, "trackInventory") SELECT id, 'ELSE-' || id, 'TRUE' FROM made`;

describe('sold out from stock', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('marks one of three sizes that is out, not the product, and leaves uncounted sizes available', async () => {
    await suite.kit.asOwner(suite.fixtures.a);
    const [full, partly] = [
      await suite.kit.createProduct({ title: 'All sizes counted', sku: 'FULL', optionGroups: SIZES }),
      await suite.kit.createProduct({ title: 'One size counted', sku: 'PART', optionGroups: SIZES }),
    ];
    await stock.count(full, 4, 0, 1);
    await stock.count(partly, 0, null, null);

    const views = [await stock.viewOf(full), await stock.viewOf(partly)];
    await stock.save(partly, { soldOut: true });

    expect(views).toEqual([
      { soldOut: false, countedFromStock: true, variants: [{ soldOut: false }, { soldOut: true }, { soldOut: false }] },
      {
        soldOut: false,
        countedFromStock: false,
        variants: [{ soldOut: true }, { soldOut: false }, { soldOut: false }],
      },
    ]);
    expect((await stock.viewOf(partly)).soldOut).toBe(true);
  });

  it('refuses the switch of a fully counted product over GraphQL and REST, in both languages', async () => {
    await suite.kit.asOwner(suite.fixtures.a);
    const lamp = await suite.kit.createProduct({ title: 'Counted lamp' });
    await stock.count(lamp, 2);

    const failure = await failureOf(stock.save(lamp, { soldOut: true }));
    const path = `/catalog/products/${rawId(lamp.id)}`;
    const refusals = [];
    for (const language of ['en', 'ar']) {
      refusals.push(await suite.kit.rest('PATCH', `${path}?languageCode=${language}`, { settings: { soldOut: true } }));
    }

    expect(failure.codes).toEqual([CATALOG_ERROR_CODES.SOLD_OUT_FROM_STOCK]);
    expect(refusals.map(({ status }) => status)).toEqual([409, 409]);
    expect(refusals.map(({ text }) => text)).toEqual([
      expect.stringContaining('its stock decides'),
      expect.stringContaining('يحدد المخزون'),
    ]);
    expect((await stock.viewOf(lamp)).soldOut).toBe(false);
  });

  it('gives the list, the sold-out tab, the editor and the storefront the same answer', async () => {
    const { a } = suite.fixtures;
    await suite.kit.asOwner(a);
    const [out, left] = [
      await suite.kit.createProduct({ title: 'Counted out' }),
      await suite.kit.createProduct({ title: 'Counted left' }),
    ];
    await stock.save(left, { soldOut: true });
    await stock.count(out, 0);
    await stock.count(left, 1);

    const all = new Map((await stock.listOf({ take: 100 })).items.map(({ id, soldOut }) => [id, soldOut]));
    const tab = (await stock.listOf({ tab: 'sold-out', take: 100 })).items.map(({ id }) => id);
    const [kept, hidden] = [await stock.publicProducts('keep'), await stock.publicProducts('hide')];

    expect([all.get(out.id), all.get(left.id)]).toEqual([true, false]);
    expect([tab.includes(out.id), tab.includes(left.id)]).toEqual([true, false]);
    expect([(await stock.viewOf(out)).soldOut, (await stock.viewOf(left)).soldOut]).toEqual([true, false]);
    expect([kept.get('Counted out')?.soldOut, kept.get('Counted left')?.soldOut]).toEqual([true, false]);
    expect([hidden.has('Counted out'), hidden.get('Counted left')?.soldOut]).toEqual([false, false]);
  });

  it("neither lists, counts nor stops another business's counted, sold-out product", async () => {
    await suite.kit.asOwner(suite.fixtures.b);
    const foreign = await suite.kit.createProduct({ title: 'Foreign counted' });
    await stock.count(foreign, 0);
    await suite.kit.asOwner(suite.fixtures.a);

    const page = await stock.listOf({ tab: 'sold-out', take: 100 });
    const { stopCatalogSoldOutOrders: stopped } = await suite.kit.gql<{
      stopCatalogSoldOutOrders: { changed: { productId: string }[] };
    }>(STOP);

    expect(page.items.map(({ id }) => id)).not.toContain(foreign.id);
    expect(page.totalItems).toBe(page.items.length);
    expect(stopped.changed.map(({ productId }) => productId)).not.toContain(foreign.id);
  });

  it('pages and hides sold-out products with one query that names no ids and works out only its own store', async () => {
    const { a, b } = suite.fixtures;
    const elsewhere = await suite.kit.contextOf(b.stores[0]);
    await suite.kit.query(PRODUCTS_ELSEWHERE_SQL, [elsewhere.channelId]);
    await suite.kit.asOwner(a, a.stores[1]);
    const mine = [];
    for (const title of ['Paged one', 'Paged two', 'Paged three']) mine.push(await suite.kit.createProduct({ title }));
    for (const product of mine.slice(0, 2)) await stock.count(product, 0);
    const built = vi.spyOn(suite.kit.service(ListQueryBuilder), 'build');
    const ctx = await suite.kit.contextOf(a.stores[1]);
    const pages = suite.kit.service(VendureProductPages);
    const soldOut = { scope: scopeOf(a, a.stores[1]), is: true };

    const first = await pages.idsOf(ctx, { soldOut, sort: 'id-asc', skip: 0, take: 1 });
    const second = await pages.idsOf(ctx, { soldOut, sort: 'id-asc', skip: 1, take: 1 });
    const left = await pages.idsOf(ctx, { soldOut: { ...soldOut, is: false }, skip: 0, take: 10 });

    const idsOf = (products: readonly { readonly id: ID }[]) => products.map(({ id }) => rawId(String(id)));
    expect([...first.ids, ...second.ids]).toEqual(idsOf(mine.slice(0, 2)));
    expect([first.totalItems, second.totalItems]).toEqual([2, 2]);
    expect(left).toEqual({ ids: idsOf(mine.slice(2)), totalItems: 1 });
    const [sql, parameters] = (
      built.mock.results[0]?.value as ReturnType<ListQueryBuilder['build']>
    ).getQueryAndParameters();
    expect(sql).not.toMatch(/"product"\."id" (NOT )?IN\s*\(/);
    const reads = (await stock.readsOf(sql, parameters)).filter((node) =>
      ['product', 'product_variant'].includes(node['Relation Name'] ?? ''),
    );
    expect(new Set(reads.map((node) => node['Relation Name']))).toEqual(new Set(['product', 'product_variant']));
    expect(reads.filter((node) => node['Node Type'] === 'Seq Scan')).toEqual([]);
    expect(Math.max(...reads.map((node) => node['Actual Loops'] ?? 0))).toBeLessThanOrEqual(mine.length);
  });
});

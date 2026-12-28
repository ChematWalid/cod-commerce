import { ACTIVITY_LOG_SCHEMA, RbacPlugin } from '@cod/plugin-rbac';
import { CATALOG_ERROR_CODES, toBusinessId, toStoreId } from '@cod/shared';
import { failureOf, type StoreFixture } from '@cod/testing';
import { type ID, ListQueryBuilder } from '@vendure/core';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { VendureProductPages } from '../../infrastructure/vendure-product-pages';
import { catalogSuite, type ProductResult, rawId, UPDATE_PRODUCT } from './catalog-kit';
import { CatalogReadProbePlugin, type ProbedProduct } from './catalog-read-probe';

const suite = catalogSuite(1020, {
  plugins: [RbacPlugin, CatalogReadProbePlugin],
  partitionedSchemas: [ACTIVITY_LOG_SCHEMA],
});
const SIZES = [{ name: 'Size', values: ['S', 'M', 'L'] }];
const VIEW = `query ($id: ID!) { catalogProduct(id: $id) { soldOut countedFromStock variants { soldOut } } }`;
const LIST = `query ($options: CatalogProductListInput) {
  catalogProducts(options: $options) { totalItems items { id soldOut } }
}`;
const STOP = `mutation { stopCatalogSoldOutOrders(input: {}) { changed { productId } } }`;

interface SaleView {
  readonly soldOut: boolean;
  readonly countedFromStock: boolean;
  readonly variants: readonly { readonly soldOut: boolean }[];
}
interface ListedPage {
  readonly totalItems: number;
  readonly items: readonly { readonly id: string; readonly soldOut: boolean }[];
}
interface PlanNode {
  readonly 'Node Type': string;
  readonly 'Relation Name'?: string;
  readonly 'Actual Loops'?: number;
  readonly Plans?: readonly PlanNode[];
}

async function count(product: ProductResult, ...units: readonly (number | null)[]): Promise<void> {
  for (const [index, left] of units.entries()) {
    if (left === null) continue;
    const variantId = rawId(product.variants[index]?.id ?? '');
    await suite.kit.query(`UPDATE product_variant SET "trackInventory" = 'TRUE' WHERE id = $1`, [variantId]);
    await suite.kit.query('DELETE FROM stock_level WHERE "productVariantId" = $1', [variantId]);
    await suite.kit.query(
      `INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand", "stockAllocated")
       SELECT $1, min(id), $2 + 3, 3 FROM stock_location`,
      [variantId, left],
    );
  }
}

const viewOf = async ({ id }: ProductResult) =>
  (await suite.kit.gql<{ catalogProduct: SaleView }>(VIEW, { id })).catalogProduct;
const listOf = async (options: object) =>
  (await suite.kit.gql<{ catalogProducts: ListedPage }>(LIST, { options })).catalogProducts;
const save = ({ id }: ProductResult, settings: object) => suite.kit.gql(UPDATE_PRODUCT, { id, input: { settings } });
const scopeOf = (business: { readonly businessId: string }, store: StoreFixture) => ({
  businessId: toBusinessId(business.businessId),
  storeId: toStoreId(store.id),
});

const PRODUCTS_ELSEWHERE_SQL = `
  WITH made AS (INSERT INTO product (enabled) SELECT true FROM generate_series(1, 3000) RETURNING id),
    listed AS (INSERT INTO product_channels_channel ("productId", "channelId") SELECT id, $1::int FROM made)
  INSERT INTO product_variant ("productId", sku, "trackInventory") SELECT id, 'ELSE-' || id, 'TRUE' FROM made`;

const nodesOf = (node: PlanNode): PlanNode[] => [node, ...(node.Plans ?? []).flatMap(nodesOf)];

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
    await count(full, 4, 0, 1);
    await count(partly, 0, null, null);

    const views = [await viewOf(full), await viewOf(partly)];
    await save(partly, { soldOut: true });

    expect(views).toEqual([
      { soldOut: false, countedFromStock: true, variants: [{ soldOut: false }, { soldOut: true }, { soldOut: false }] },
      {
        soldOut: false,
        countedFromStock: false,
        variants: [{ soldOut: true }, { soldOut: false }, { soldOut: false }],
      },
    ]);
    expect((await viewOf(partly)).soldOut).toBe(true);
  });

  it('refuses the switch of a fully counted product over GraphQL and REST, in both languages', async () => {
    await suite.kit.asOwner(suite.fixtures.a);
    const lamp = await suite.kit.createProduct({ title: 'Counted lamp' });
    await count(lamp, 2);

    const failure = await failureOf(save(lamp, { soldOut: true }));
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
    expect((await viewOf(lamp)).soldOut).toBe(false);
  });

  it('gives the list, the sold-out tab, the editor and the storefront the same answer', async () => {
    const { a } = suite.fixtures;
    await suite.kit.asOwner(a);
    const [out, left] = [
      await suite.kit.createProduct({ title: 'Counted out' }),
      await suite.kit.createProduct({ title: 'Counted left' }),
    ];
    await save(left, { soldOut: true });
    await count(out, 0);
    await count(left, 1);
    const publicTitles = async (behaviour: 'keep' | 'hide') => {
      await suite.kit.query('UPDATE "store" SET "soldOutBehavior" = $1 WHERE id = $2', [behaviour, a.stores[0].id]);
      const { body } = await suite.kit.rest('GET', '/test/catalog-read/list?context=listing');
      return new Map((body as ProbedProduct[]).map(({ title, soldOut }) => [title, soldOut]));
    };

    const all = new Map((await listOf({ take: 100 })).items.map(({ id, soldOut }) => [id, soldOut]));
    const tab = (await listOf({ tab: 'sold-out', take: 100 })).items.map(({ id }) => id);
    const [kept, hidden] = [await publicTitles('keep'), await publicTitles('hide')];

    expect([all.get(out.id), all.get(left.id)]).toEqual([true, false]);
    expect([tab.includes(out.id), tab.includes(left.id)]).toEqual([true, false]);
    expect([(await viewOf(out)).soldOut, (await viewOf(left)).soldOut]).toEqual([true, false]);
    expect([kept.get('Counted out'), kept.get('Counted left')]).toEqual([true, false]);
    expect([hidden.has('Counted out'), hidden.get('Counted left')]).toEqual([false, false]);
  });

  it("neither lists, counts nor stops another business's counted, sold-out product", async () => {
    await suite.kit.asOwner(suite.fixtures.b);
    const foreign = await suite.kit.createProduct({ title: 'Foreign counted' });
    await count(foreign, 0);
    await suite.kit.asOwner(suite.fixtures.a);

    const page = await listOf({ tab: 'sold-out', take: 100 });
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
    for (const product of mine.slice(0, 2)) await count(product, 0);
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
    await suite.kit.query('ANALYZE product, product_channels_channel, product_variant, catalog_product_settings');
    const [explained] = await suite.kit.query<{ 'QUERY PLAN': readonly { Plan: PlanNode }[] }>(
      `EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`,
      parameters,
    );
    const plan = explained?.['QUERY PLAN'][0]?.Plan;
    if (plan === undefined) throw new Error('the query has no plan');
    const reads = nodesOf(plan).filter((node) => ['product', 'product_variant'].includes(node['Relation Name'] ?? ''));
    expect(new Set(reads.map((node) => node['Relation Name']))).toEqual(new Set(['product', 'product_variant']));
    expect(reads.filter((node) => node['Node Type'] === 'Seq Scan')).toEqual([]);
    expect(Math.max(...reads.map((node) => node['Actual Loops'] ?? 0))).toBeLessThanOrEqual(mine.length);
  });
});

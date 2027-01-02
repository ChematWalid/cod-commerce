import { toBusinessId, toStoreId } from '@cod/shared';
import type { BusinessFixture, StoreFixture } from '@cod/testing';
import { ListQueryBuilder, Product } from '@vendure/core';
import { vi } from 'vitest';
import { VendureProductPages } from '../../infrastructure/vendure-product-pages';
import { type CatalogSuite, type ProductResult, rawId, UPDATE_PRODUCT } from './catalog-kit';
import type { ProbedProduct } from './catalog-read-probe';

const VIEW = `query ($id: ID!) { catalogProduct(id: $id) { soldOut countedFromStock variants { soldOut } } }`;
const LIST = `query ($options: CatalogProductListInput) {
  catalogProducts(options: $options) { totalItems items { id soldOut } }
}`;
const READ_BY_THE_RULE = ['product', 'product_variant', 'catalog_pack_option', 'stock_level'];

const MANY_PACKS_SQL = `
  WITH made AS (
    INSERT INTO product (enabled, "customFieldsType") SELECT true, 'pack' FROM generate_series(1, $6::int) RETURNING id
  ), listed AS (
    INSERT INTO product_channels_channel ("productId", "channelId") SELECT id, $1::int FROM made
  ), packs AS (
    INSERT INTO product_variant ("productId", sku, "trackInventory")
    SELECT id, 'PACK-' || id, 'FALSE' FROM made RETURNING id, "productId"
  ), shelves AS (
    INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand", "stockAllocated")
    SELECT packs.id, (SELECT min(id) FROM stock_location), 0, 0 FROM packs
  )
  INSERT INTO catalog_pack_option
    ("businessId", "storeId", "packVariantId", "position", "packProductId", "productId", "variantId", "quantity")
  SELECT $2::bigint, $3::bigint, packs.id, held."position", packs."productId", goods."productId", held."variantId", 1
    FROM packs
    CROSS JOIN (VALUES (0, $4::int, NULL::int), (1, $5::int, $5::int)) held ("position", "goodsId", "variantId")
    JOIN product_variant goods ON goods.id = held."goodsId"`;

interface SaleView {
  readonly soldOut: boolean;
  readonly countedFromStock: boolean;
  readonly variants: readonly { readonly soldOut: boolean }[];
}
interface ListedPage {
  readonly totalItems: number;
  readonly items: readonly { readonly id: string; readonly soldOut: boolean }[];
}
export interface PlanNode {
  readonly 'Node Type': string;
  readonly 'Relation Name'?: string;
  readonly 'Actual Loops'?: number;
  readonly 'Actual Rows'?: number;
  readonly Plans?: readonly PlanNode[];
}

const nodesOf = (node: PlanNode): PlanNode[] => [node, ...(node.Plans ?? []).flatMap(nodesOf)];

export const scopeOf = (business: BusinessFixture, store: StoreFixture) => ({
  businessId: toBusinessId(business.businessId),
  storeId: toStoreId(store.id),
});

export class SoldOutKit {
  constructor(private readonly suite: CatalogSuite) {}

  async countVariant(variantId: string, left: number): Promise<void> {
    const { kit } = this.suite;
    await kit.query(`UPDATE product_variant SET "trackInventory" = 'TRUE' WHERE id = $1`, [variantId]);
    await kit.query('DELETE FROM stock_level WHERE "productVariantId" = $1', [variantId]);
    await kit.query(
      `INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand", "stockAllocated")
       SELECT $1, min(id), $2 + 3, 3 FROM stock_location`,
      [variantId, left],
    );
  }

  async count(product: ProductResult, ...units: readonly (number | null)[]): Promise<void> {
    for (const [index, left] of units.entries()) {
      if (left !== null) await this.countVariant(rawId(product.variants[index]?.id ?? ''), left);
    }
  }

  save({ id }: ProductResult, settings: object): Promise<unknown> {
    return this.suite.kit.gql(UPDATE_PRODUCT, { id, input: { settings } });
  }

  async viewOf({ id }: ProductResult): Promise<SaleView> {
    return (await this.suite.kit.gql<{ catalogProduct: SaleView }>(VIEW, { id })).catalogProduct;
  }

  async listOf(options: object): Promise<ListedPage> {
    return (await this.suite.kit.gql<{ catalogProducts: ListedPage }>(LIST, { options })).catalogProducts;
  }

  async publicProducts(
    behaviour: 'keep' | 'hide',
    store: StoreFixture = this.suite.fixtures.a.stores[0],
  ): Promise<ReadonlyMap<string, ProbedProduct>> {
    await this.suite.kit.query('UPDATE "store" SET "soldOutBehavior" = $1 WHERE id = $2', [behaviour, store.id]);
    const { body } = await this.suite.kit.rest('GET', '/test/catalog-read/list?context=listing');
    return new Map((body as ProbedProduct[]).map((product) => [product.title, product]));
  }

  async insertPacks(
    { business, store }: { readonly business: BusinessFixture; readonly store: StoreFixture },
    [openGoods, pinnedGoods]: readonly [string, string],
    packs: number,
  ): Promise<void> {
    const { channelId } = await this.suite.kit.contextOf(store);
    const values = [channelId, business.businessId, store.id, openGoods, pinnedGoods, packs];
    await this.suite.kit.query(MANY_PACKS_SQL, values);
  }

  async readsOfSoldOutPage(business: BusinessFixture, store: StoreFixture): Promise<readonly PlanNode[]> {
    const { kit } = this.suite;
    const built = vi.spyOn(kit.service(ListQueryBuilder), 'build');
    const soldOut = { scope: scopeOf(business, store), is: true };
    await kit.service(VendureProductPages).idsOf(await kit.contextOf(store), { soldOut, skip: 0, take: 100 });
    const ofProducts = built.mock.calls.findIndex(([entity]) => entity === Product);
    const page = built.mock.results[ofProducts]?.value as ReturnType<ListQueryBuilder['build']>;
    return this.readsOf(...page.getQueryAndParameters());
  }

  async readsOf(sql: string, parameters: readonly unknown[]): Promise<readonly PlanNode[]> {
    await this.suite.kit.query(
      `ANALYZE product, product_channels_channel, product_variant, catalog_product_settings, catalog_pack_option,
         stock_level`,
    );
    const [explained] = await this.suite.kit.query<{ 'QUERY PLAN': readonly { Plan: PlanNode }[] }>(
      `EXPLAIN (ANALYZE, FORMAT JSON) ${sql}`,
      parameters,
    );
    const plan = explained?.['QUERY PLAN'][0]?.Plan;
    if (plan === undefined) throw new Error('the query has no plan');
    return nodesOf(plan).filter((node) => READ_BY_THE_RULE.includes(node['Relation Name'] ?? ''));
  }
}

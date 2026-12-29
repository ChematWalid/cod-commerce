import {
  type CatalogStoreScope,
  type HoldingPack,
  type PackPosition,
  PackOptionsReader,
  PacksHoldingReader,
} from '@cod/plugin-catalog';
import { toBusinessId, toStoreId } from '@cod/shared';
import { type BusinessFixture, rawTestId, type StoreFixture } from '@cod/testing';
import { type RequestContext, RequestContextService } from '@vendure/core';
import { type PacksSuite, type ProductResult, SAVE_PACK } from './packs-kit';

export interface OptionRow {
  readonly packVariantId: number;
  readonly variantId: number | null;
}

export interface ShirtCapAndPack {
  readonly shirt: ProductResult;
  readonly cap: ProductResult;
  readonly pack: ProductResult;
  readonly red: string;
  readonly blue: string;
}

export function variantOf(product: ProductResult, value?: string): string {
  const found = product.variants.find((variant) => variant.optionValues[0] === value);
  if (found === undefined) throw new Error(`no variant ${value ?? 'without options'}`);
  return found.id;
}

export const choiceIds = (position: PackPosition | undefined): string[] =>
  (position?.choices ?? []).map((choice) => choice.variantId);

export const scopeOf = (business: BusinessFixture, store: StoreFixture): CatalogStoreScope => ({
  businessId: toBusinessId(business.businessId),
  storeId: toStoreId(store.id),
});

export class PackOptionsKit {
  constructor(private readonly suite: PacksSuite) {}

  contextOn(channelToken: string): Promise<RequestContext> {
    return this.suite.kit.app.get(RequestContextService).create({ apiType: 'admin', channelOrToken: channelToken });
  }

  async optionsOf(
    variantIds: readonly string[],
    business = this.suite.fixtures.a,
    store: StoreFixture = business.stores[0],
  ): Promise<ReadonlyMap<string, readonly PackPosition[]>> {
    const reader = this.suite.kit.app.get(PackOptionsReader);
    return reader.of(await this.contextOn(store.channelToken), scopeOf(business, store), variantIds.map(rawTestId));
  }

  async packsHolding(product: ProductResult, business = this.suite.fixtures.a): Promise<readonly HoldingPack[]> {
    const [store] = business.stores;
    const reader = this.suite.kit.app.get(PacksHoldingReader);
    return reader.of(await this.contextOn(store.channelToken), scopeOf(business, store), rawTestId(product.id));
  }

  async isHeld(product: ProductResult, business = this.suite.fixtures.a): Promise<boolean> {
    const [store] = business.stores;
    const reader = this.suite.kit.app.get(PacksHoldingReader);
    return reader.isHeld(await this.contextOn(store.channelToken), scopeOf(business, store), rawTestId(product.id));
  }

  async positionsOf(pack: ProductResult): Promise<readonly PackPosition[]> {
    const variantId = variantOf(await this.fresh(pack));
    return (await this.optionsOf([variantId])).get(rawTestId(variantId)) ?? [];
  }

  async packChanges(pack: ProductResult): Promise<number> {
    const [row] = await this.suite.kit.query<{ count: number }>(
      `SELECT count(*)::int AS count FROM outbox_event WHERE topic = 'product.changed' AND "aggregateId" = $1`,
      [rawTestId(pack.id)],
    );
    return row?.count ?? 0;
  }

  optionRows(pack: ProductResult): Promise<OptionRow[]> {
    return this.suite.kit.query<OptionRow>(
      `SELECT "packVariantId", "position", "productId", "variantId", "quantity" FROM catalog_pack_option
        WHERE "packProductId" = $1 ORDER BY "packVariantId", "position"`,
      [Number(rawTestId(pack.id))],
    );
  }

  async save(pack: ProductResult, input: Record<string, unknown>): Promise<void> {
    await this.suite.kit.gql(SAVE_PACK, { id: pack.id, input });
  }

  async fresh(product: ProductResult): Promise<ProductResult> {
    const read = await this.suite.kit.product(product.id);
    if (read === null) throw new Error('the product is gone');
    return read;
  }

  async shirtCapAndPack(): Promise<ShirtCapAndPack> {
    const { kit, fixtures } = this.suite;
    await kit.asOwner(fixtures.a);
    const optionGroups = [{ name: 'Color', values: ['Red', 'Blue'] }];
    const shirt = await kit.createProduct({ title: 'Shirt', price: 2000, optionGroups });
    const cap = await kit.createProduct({ title: 'Cap', price: 500 });
    const pack = await kit.createPackProduct();
    return { shirt, cap, pack, red: variantOf(shirt, 'Red'), blue: variantOf(shirt, 'Blue') };
  }
}

import type { CatalogProductCommands } from '@cod/plugin-catalog';
import type { RequestContext } from '@vendure/core';
import type { GetPackService } from '../application/get-pack.service';
import type { SavePackService } from '../application/save-pack.service';
import type { PackDefinition } from '../domain/pack';
import { asOperationContext } from '../domain/ports/operation-context';
import type { StoreScope } from '../domain/store-scope';

/** A demo pack and what it holds, by the SKUs of the store's demo products. */
export interface DemoPackInput {
  readonly sku: string;
  readonly price: number;
  readonly packed: readonly { readonly sku: string; readonly quantity: number }[];
}

export class DemoPackProductMissingError extends Error {
  constructor(readonly sku: string) {
    super(`The store holds no single product with the SKU ${sku}`);
    this.name = 'DemoPackProductMissingError';
  }
}

const definitionOf = (price: number, components: PackDefinition['components']): PackDefinition => ({
  packPricingMode: 'fixed',
  packFixedPrice: price,
  packDiscountType: null,
  packDiscountValue: null,
  packVariantMode: 'per_component',
  packSharedOption: null,
  packWeightMode: 'components_sum',
  packFixedWeightGrams: null,
  components,
});

/** Fills the demo packs of a store that hold nothing yet; one that was filled, or changed since, is left alone. */
export class DemoPackSeedService {
  constructor(
    private readonly products: Pick<CatalogProductCommands, 'findBySkus'>,
    private readonly getting: Pick<GetPackService, 'get'>,
    private readonly saving: Pick<SavePackService, 'save'>,
  ) {}

  async ensurePacked(ctx: RequestContext, scope: StoreScope, packs: readonly DemoPackInput[]): Promise<void> {
    for (const pack of packs) await this.ensureOne(ctx, scope, pack);
  }

  private async ensureOne(ctx: RequestContext, scope: StoreScope, { sku, price, packed }: DemoPackInput) {
    const matches = await this.products.findBySkus(ctx, scope, [sku, ...packed.map((held) => held.sku)]);
    const productIdOf = (wanted: string): string => {
      const match = matches.get(wanted);
      if (match?.kind !== 'one') throw new DemoPackProductMissingError(wanted);
      return match.productId;
    };
    const productId = productIdOf(sku);
    const operation = asOperationContext(ctx);
    if ((await this.getting.get(operation, scope, productId)) !== undefined) return;
    const components = packed.map((held) => ({
      productId: productIdOf(held.sku),
      variantId: null,
      quantity: held.quantity,
    }));
    await this.saving.save(operation, scope, { productId, definition: definitionOf(price, components) });
  }
}

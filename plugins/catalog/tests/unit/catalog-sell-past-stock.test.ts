import { productInputSchema, type ProductType } from '@cod/shared';
import type { ProductVariantService, RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { CreateProductService } from '../../application/create-product.service';
import { ProductNotFoundError } from '../../domain/errors';
import { CatalogSellPastStock } from '../../infrastructure/catalog-sell-past-stock';
import type { CatalogStoreContexts } from '../../infrastructure/store-context';
import { ProductWorld } from '../fakes/product-world';
import { scopeA, scopeB } from '../support/builders';

interface Threshold {
  readonly outOfStockThreshold: number;
  readonly useGlobalOutOfStockThreshold: boolean;
}

async function productWhose(allowOutOfStockOrders: boolean, type: ProductType = 'physical') {
  const world = new ProductWorld();
  const input = productInputSchema.parse({
    title: 'Shirt',
    status: 'active',
    price: 2500,
    type,
    ...(type !== 'pack' && {
      settings: {
        isFragile: false,
        allowParcelOpening: false,
        soldOut: false,
        quantityRules: { enabled: false, min: 1, step: 1 },
        allowOutOfStockOrders,
      },
    }),
  });
  const { product } = await new CreateProductService(world.ports).create(world.ctxOf(scopeA), scopeA, input);
  const stored = new Map<unknown, Threshold>(
    product.variants.map(({ id }) => [id, { outOfStockThreshold: 0, useGlobalOutOfStockThreshold: true }]),
  );
  const writes: unknown[] = [];
  const variants = {
    findByIds: (_ctx: unknown, ids: readonly unknown[]) =>
      Promise.resolve(ids.map((id) => ({ id, ...stored.get(id) }))),
    update: (_ctx: unknown, changes: readonly ({ id: unknown } & Threshold)[]) => {
      writes.push(...changes);
      for (const { id, ...threshold } of changes) stored.set(id, threshold);
      return Promise.resolve([]);
    },
  } as unknown as ProductVariantService;
  const contexts = { assertScope: () => Promise.resolve() } as unknown as CatalogStoreContexts;
  const selling = new CatalogSellPastStock(contexts, world.products, world.settings, variants);
  const apply = (scope = scopeA) => selling.apply(world.ctxOf(scope) as unknown as RequestContext, scope, product.id);
  return { apply, writes, variantId: product.variants[0]?.id };
}

describe('telling Vendure whether a product sells past its stock', () => {
  it.each([
    [true, -1_000_000],
    [false, 0],
  ])('when the setting is %s, sets a threshold of %d on every variant, once', async (allowed, threshold) => {
    const { apply, writes, variantId } = await productWhose(allowed);

    await apply();
    await apply();

    expect(writes).toEqual([{ id: variantId, outOfStockThreshold: threshold, useGlobalOutOfStockThreshold: false }]);
  });

  it('never makes a pack stop at its own stock: its products decide', async () => {
    const { apply, writes, variantId } = await productWhose(false, 'pack');

    await apply();

    expect(writes).toEqual([{ id: variantId, outOfStockThreshold: -1_000_000, useGlobalOutOfStockThreshold: false }]);
  });

  it('refuses a product the store does not have', async () => {
    const { apply, writes } = await productWhose(true);

    await expect(apply(scopeB)).rejects.toBeInstanceOf(ProductNotFoundError);

    expect(writes).toEqual([]);
  });
});

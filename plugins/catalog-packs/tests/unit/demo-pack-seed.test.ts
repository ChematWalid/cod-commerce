import type { SkuMatch } from '@cod/plugin-catalog';
import type { RequestContext } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { GetPackService } from '../../application/get-pack.service';
import { SavePackService } from '../../application/save-pack.service';
import type { StoreScope } from '../../domain/store-scope';
import { DemoPackProductMissingError, DemoPackSeedService } from '../../infrastructure/demo-pack-seed.service';
import { packWorld, SCOPE_A, SCOPE_B } from '../fakes/pack-world';
import { aProduct, aSizedProduct } from '../support/builders';

const CTX = {} as RequestContext;
const PACK = {
  sku: 'PACK',
  price: 6_900,
  packed: [
    { sku: 'DRESS', quantity: 1 },
    { sku: 'CUSHION', quantity: 2 },
  ],
};
const IDS: Readonly<Record<string, string>> = { PACK: '20', DRESS: '11', CUSHION: '12' };

const matchOf = (id: string | undefined): SkuMatch =>
  id === undefined
    ? { kind: 'none' }
    : ({ kind: 'one', productId: id, variantId: null, productType: 'physical' } as unknown as SkuMatch);

function arranged(ids = IDS) {
  const world = packWorld();
  world.catalog.put(
    SCOPE_A,
    aSizedProduct('11', 'Color', ['Black', 'Beige'], 4_900),
    aSizedProduct('12', 'Color', ['Red', 'Beige'], 1_600),
    aProduct({ id: '20', type: 'pack', price: 6_900 }),
  );
  const products = {
    findBySkus: (_ctx: RequestContext, _scope: StoreScope, skus: readonly string[]) =>
      Promise.resolve(new Map(skus.map((sku) => [sku, matchOf(ids[sku])]))),
  };
  const saving = new SavePackService(world.ports);
  return { ...world, seed: new DemoPackSeedService(products, new GetPackService(world.ports), saving) };
}

describe('DemoPackSeedService', () => {
  it('fills the pack at its own price, with every variant left for the buyer to pick', async () => {
    const { seed, packs } = arranged();

    await seed.ensurePacked(CTX, SCOPE_A, [PACK]);

    expect(packs.all(SCOPE_A)).toMatchObject([
      {
        productId: '20',
        status: 'ok',
        packPricingMode: 'fixed',
        packFixedPrice: 6_900,
        packVariantMode: 'per_component',
        components: [
          { productId: '11', variantId: null, quantity: 1 },
          { productId: '12', variantId: null, quantity: 2 },
        ],
      },
    ]);
    expect(packs.all(SCOPE_B)).toEqual([]);
  });

  it('writes nothing the second time', async () => {
    const { seed, catalog, packs } = arranged();
    await seed.ensurePacked(CTX, SCOPE_A, [PACK]);
    const [writes, saveLocks, stored] = [catalog.writes.length, catalog.saveLocks.length, packs.all(SCOPE_A)];

    await seed.ensurePacked(CTX, SCOPE_A, [PACK]);

    expect([catalog.writes.length, catalog.saveLocks.length]).toEqual([writes, saveLocks]);
    expect(packs.all(SCOPE_A)).toEqual(stored);
  });

  it('refuses a pack whose product is not in the store, and saves nothing', async () => {
    const { seed, packs } = arranged({ PACK: '20', DRESS: '11' });

    await expect(seed.ensurePacked(CTX, SCOPE_A, [PACK])).rejects.toThrow(DemoPackProductMissingError);

    expect(packs.all(SCOPE_A)).toEqual([]);
  });
});

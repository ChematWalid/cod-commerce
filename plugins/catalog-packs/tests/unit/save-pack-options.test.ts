import { describe, expect, it } from 'vitest';
import { SavePackService } from '../../application/save-pack.service';
import { CTX, packWorld, SCOPE_A } from '../fakes/pack-world';
import { aDefinition, aProduct, aSizedProduct } from '../support/builders';

function arranged() {
  const world = packWorld();
  world.catalog.put(
    SCOPE_A,
    aProduct({ id: '11', price: 1500, weight: 300 }),
    aProduct({ id: '12', price: 2000, weight: 500 }),
    aProduct({ id: '20', type: 'pack', price: 0 }),
  );
  return { ...world, saving: new SavePackService(world.ports) };
}

describe('SavePackService and the options of the pack (D6711)', () => {
  it('a save that ends stale takes the options away and tells the change once', async () => {
    // Arrange
    const { catalog, saving } = arranged();
    await saving.save(CTX, SCOPE_A, { productId: '20', definition: aDefinition() });
    const toldBefore = catalog.changesTold;
    catalog.put(SCOPE_A, aProduct({ id: '12', price: 2000, weight: 500, status: 'draft' }));

    // Act
    await saving.save(CTX, SCOPE_A, { productId: '20', definition: aDefinition() });
    await saving.save(CTX, SCOPE_A, { productId: '20', definition: aDefinition() });

    // Assert
    expect(catalog.optionsOf(SCOPE_A, '20')).toEqual([]);
    expect(catalog.changesTold - toldBefore).toBe(1);
  });

  it('writes another pinned variant even when the price stays the same', async () => {
    // Arrange
    const { catalog, saving } = arranged();
    catalog.put(SCOPE_A, aSizedProduct('11', 'Color', ['Red', 'Blue'], 1500));
    const pinning = (variantId: string) =>
      aDefinition({
        components: [
          { productId: '11', variantId, quantity: 1 },
          { productId: '12', variantId: null, quantity: 1 },
        ],
      });
    await saving.save(CTX, SCOPE_A, { productId: '20', definition: pinning('1101') });

    // Act
    await saving.save(CTX, SCOPE_A, { productId: '20', definition: pinning('1102') });

    // Assert
    expect(catalog.optionsOf(SCOPE_A, '20')[0]?.positions[0]?.variantId).toBe('1102');
  });
});

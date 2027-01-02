import { productInputSchema } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { ClearPackOptionsService } from '../../application/clear-pack-options.service';
import { CreateProductService } from '../../application/create-product.service';
import { DeleteProductService } from '../../application/delete-product.service';
import type { ProductView } from '../../application/product-view';
import { type PackValues, WritePackValuesService } from '../../application/write-pack-values.service';
import type { CoreId } from '../../domain/core-id';
import { InvalidCatalogInputError, ProductNotFoundError } from '../../domain/errors';
import { ProductWorld } from '../fakes/product-world';
import { scopeA, scopeB } from '../support/builders';

const RED = { productId: '11', variantId: '111', quantity: 1 };
const ANY_CAP = { productId: '12', variantId: null, quantity: 2 };

describe('the options of a pack (D6711)', () => {
  let world: ProductWorld;
  let pack: ProductView;
  const ctx = () => world.ctxOf(scopeA);
  const held = (id: CoreId = pack.id) => world.packOptions.ofPack(ctx(), scopeA, id);
  const write = (values: Partial<PackValues>) =>
    new WritePackValuesService(world.ports).write(ctx(), scopeA, {
      productId: pack.id,
      price: 3000,
      weight: 0,
      sharedOption: null,
      options: [{ packValue: null, positions: [RED, ANY_CAP] }],
      ...values,
    });

  beforeEach(async () => {
    world = new ProductWorld();
    const command = productInputSchema.parse({ title: 'Duo', status: 'active', price: 0, type: 'pack' });
    pack = (await new CreateProductService(world.ports).create(ctx(), scopeA, command)).product;
    world.events.length = 0;
  });

  it('are stored for the one variant of a pack without sizes', async () => {
    // Act
    const { product } = await write({});

    // Assert
    expect(await held()).toEqual([{ packVariantId: product.variants[0]?.id, positions: [RED, ANY_CAP] }]);
    expect(world.events.map((event) => event.change)).toEqual(['updated']);
  });

  it('follow the pack variant made for each size, and leave no row of the variant it replaces', async () => {
    // Arrange
    await write({});
    const small = [{ productId: '11', variantId: '112', quantity: 1 }];
    const medium = [{ productId: '11', variantId: '113', quantity: 1 }];

    // Act
    const { product } = await write({
      sharedOption: {
        name: 'Size',
        values: [
          { value: 'S', price: 3000 },
          { value: 'M', price: 3000 },
        ],
      },
      options: [
        { packValue: 'M', positions: medium },
        { packValue: 'S', positions: small },
      ],
    });

    // Assert
    const [variantS, variantM] = product.variants;
    const options = await held();
    expect(options).toHaveLength(2);
    expect(options).toEqual(
      expect.arrayContaining([
        { packVariantId: variantS?.id, positions: small },
        { packVariantId: variantM?.id, positions: medium },
      ]),
    );
  });

  it('are refused when they name a value no pack variant carries', async () => {
    await expect(write({ options: [{ packValue: 'XL', positions: [RED] }] })).rejects.toBeInstanceOf(
      InvalidCatalogInputError,
    );
  });

  it.each([0, 1.5])('are refused with a quantity of %s', async (quantity) => {
    await expect(write({ options: [{ packValue: null, positions: [{ ...RED, quantity }] }] })).rejects.toBeInstanceOf(
      InvalidCatalogInputError,
    );
  });

  it('are cleared with one product.changed, and a second clear tells nothing', async () => {
    // Arrange
    await write({});
    world.events.length = 0;
    const clearing = new ClearPackOptionsService(world.ports);

    // Act
    await clearing.clear(ctx(), scopeA, pack.id);
    await clearing.clear(ctx(), scopeA, pack.id);

    // Assert
    expect(await held()).toEqual([]);
    expect(world.events).toEqual([{ scope: scopeA, productId: pack.id, change: 'updated' }]);
    expect(world.eventsOutsideTransaction).toBe(0);
  });

  it('are not cleared by another business, and a malformed id is not found', async () => {
    // Arrange
    await write({});
    const clearing = new ClearPackOptionsService(world.ports);

    // Act
    await clearing.clear(world.ctxOf(scopeB), scopeB, pack.id);

    // Assert
    expect(await held()).toHaveLength(1);
    await expect(clearing.clear(ctx(), scopeA, '07')).rejects.toBeInstanceOf(ProductNotFoundError);
  });

  it('go with the pack product when it is deleted', async () => {
    // Arrange
    await write({});

    // Act
    await new DeleteProductService(world.ports).delete(ctx(), scopeA, pack.id);

    // Assert
    expect(await held()).toEqual([]);
  });
});

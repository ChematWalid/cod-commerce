import { productInputSchema, type ProductPatchInput, productPatchSchema, type UnitsInTheWay } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { CatalogApiError } from '../../api/error-mapping';
import { CreateProductService } from '../../application/create-product.service';
import { DeleteProductService } from '../../application/delete-product.service';
import type { ProductView } from '../../application/product-view';
import { UpdateProductService } from '../../application/update-product.service';
import { OptionHasStockError, ProductHasStockError, ProductNotFoundError } from '../../domain/errors';
import { ProductWorld } from '../fakes/product-world';
import { scopeA } from '../support/builders';

const FORTY: readonly UnitsInTheWay[] = [{ kind: 'on-shelf', count: 40 }];
const SIZE = { name: 'Size', values: ['S', 'M'] };

describe('an option or a product with stock', () => {
  let world: ProductWorld;
  let shirt: ProductView;
  let withStock: Map<string, readonly UnitsInTheWay[]>;
  let asked: (readonly string[])[];
  let counted: (readonly string[])[];
  let kept: (readonly string[])[];

  beforeEach(async () => {
    world = new ProductWorld();
    withStock = new Map();
    asked = [];
    counted = [];
    kept = [];
    world.stockGuard.register({
      unitsInTheWay: (_ctx, _scope, variantIds) => {
        asked.push(variantIds);
        return Promise.resolve(new Map([...withStock].filter(([id]) => variantIds.includes(id))));
      },
      unitsOf: (_ctx, _scope, variantIds) =>
        Promise.resolve(new Map([...withStock].filter(([id]) => variantIds.includes(id)))),
      keptUnderNewOptions: (_ctx, _scope, variantIds) => {
        kept.push(variantIds);
      },
      countNew: (_ctx, _scope, variantIds) => {
        counted.push(variantIds);
        return Promise.resolve();
      },
    });
    const input = productInputSchema.parse({ title: 'Shirt', status: 'active', price: 2500, optionGroups: [SIZE] });
    shirt = (await new CreateProductService(world.ports).create(world.ctxOf(scopeA), scopeA, input)).product;
    world.events.length = 0;
  });

  const idOf = (value: string): string =>
    shirt.variants.find(({ optionValues }) => optionValues[0] === value)?.id ?? '';
  const save = (patch: ProductPatchInput) =>
    new UpdateProductService(world.ports).update(
      world.ctxOf(scopeA),
      scopeA,
      shirt.id,
      productPatchSchema.parse(patch),
    );
  const remove = () => new DeleteProductService(world.ports).delete(world.ctxOf(scopeA), scopeA, shirt.id);
  const liveIds = async () =>
    (await world.ports.products.findOne(world.ctxOf(scopeA), shirt.id))?.variants.map(({ id }) => id);

  it('is not removed by a save, which names the option and its 40 units and changes nothing', async () => {
    withStock.set(idOf('S'), FORTY);

    const saving = save({ title: 'Polo', optionGroups: [{ name: 'Size', values: ['M'] }] });

    await expect(saving).rejects.toEqual(
      expect.objectContaining({ inTheWay: [{ variantId: idOf('S'), name: 'Shirt - S', units: FORTY }] }),
    );
    await expect(saving).rejects.toBeInstanceOf(OptionHasStockError);
    expect(await liveIds()).toEqual(shirt.variants.map(({ id }) => id));
    expect(world.events).toEqual([]);
  });

  it('can become one of the new options the refusal offers: it stays the same variant with its price and its SKU', async () => {
    const [small, medium] = [idOf('S'), idOf('M')];
    withStock.set(small, FORTY);
    const optionGroups = [{ name: 'Taille', values: ['38', '40', '42'] }];

    await expect(save({ optionGroups })).rejects.toEqual(
      expect.objectContaining({ newOptions: { combinations: [['38'], ['40'], ['42']], areCounted: false } }),
    );
    asked.length = 0;
    const becomes = [{ variantId: small, optionValues: ['40'] }];
    const { product } = await save({ optionGroups, becomes });

    const before = shirt.variants.find(({ id }) => id === small);
    expect(product.variants.find(({ id }) => id === small)).toMatchObject({
      ...{ name: 'Shirt - 40', optionValues: ['40'], sku: before?.sku, price: 2500 },
    });
    expect(product.variants.map(({ optionValues }) => optionValues[0]).sort()).toEqual(['38', '40', '42']);
    expect(asked).toEqual([[medium]]);
    expect(kept).toEqual([[small]]);
  });

  it('is asked about again with its answer when another one is in the way: 38, 40 and 42 stay on offer', async () => {
    const [small, medium] = [idOf('S'), idOf('M')];
    withStock.set(small, FORTY).set(medium, FORTY);
    const optionGroups = [{ name: 'Taille', values: ['38', '40', '42'] }];

    const refused = save({ optionGroups, becomes: [{ variantId: small, optionValues: ['40'] }] });

    await expect(refused).rejects.toMatchObject({
      inTheWay: [
        { variantId: small, name: 'Shirt - S', units: FORTY },
        { variantId: medium, name: 'Shirt - M', units: FORTY },
      ],
      newOptions: { combinations: [['38'], ['40'], ['42']] },
    });
    expect(kept).toEqual([]);
  });

  it('becomes nothing when it is not an option of this product', async () => {
    const becomes = [{ variantId: '999', optionValues: ['S'] }];

    await expect(save({ becomes })).rejects.toBeInstanceOf(ProductNotFoundError);
  });

  it('is not deleted with its product', async () => {
    withStock.set(idOf('M'), FORTY);

    await expect(remove()).rejects.toBeInstanceOf(ProductHasStockError);

    expect(await liveIds()).toHaveLength(2);
  });

  it('asks only about the options that leave, and not at all when none does', async () => {
    await save({ title: 'Polo' });
    await save({ optionGroups: [{ name: 'Size', values: ['M'] }] });

    expect(asked).toEqual([[idOf('S')]]);
  });

  it('goes once it has no stock', async () => {
    await remove();

    expect(await liveIds()).toBeUndefined();
  });

  it('counts the new options of a product whose options were all counted, and of no other', async () => {
    const larger = { optionGroups: [{ name: 'Size', values: ['S', 'M', 'L'] }] };
    world.saleStates.unitsLeft.set(idOf('S'), 40);
    const { product } = await save(larger);
    const largeId = product.variants.find(({ optionValues }) => optionValues[0] === 'L')?.id ?? '';
    for (const id of [idOf('M'), largeId]) world.saleStates.unitsLeft.set(id, 0);

    const wider = await save({ optionGroups: [{ name: 'Size', values: ['S', 'M', 'L', 'XL'] }] });
    await save({ title: 'Polo' });

    const added = wider.product.variants.find(({ optionValues }) => optionValues[0] === 'XL')?.id;
    expect(counted).toEqual([[added]]);
  });

  it('counts when every option is hidden: L starts at 0, and "What is it now?" says so', async () => {
    const [small, medium] = [idOf('S'), idOf('M')];
    world.saleStates.unitsLeft.set(small, 40).set(medium, 3);
    await save({ variants: [small, medium].map((id) => ({ id, isHidden: true })) });

    const { product } = await save({ optionGroups: [{ name: 'Size', values: ['S', 'M', 'L'] }] });
    const largeId = product.variants.find(({ optionValues }) => optionValues[0] === 'L')?.id ?? '';
    world.saleStates.unitsLeft.set(largeId, 0);
    withStock.set(small, FORTY);
    const refused = save({ optionGroups: [{ name: 'Taille', values: ['38', '40', '42'] }] });

    expect(counted).toEqual([[largeId]]);
    await expect(refused).rejects.toMatchObject({ newOptions: { areCounted: true } });
  });

  it('stays counted for its new options when only a hidden one is not counted', async () => {
    world.saleStates.unitsLeft.set(idOf('S'), 40);
    await save({ variants: [{ id: idOf('M'), isHidden: true }] });

    await save({ optionGroups: [{ name: 'Size', values: ['S', 'M', 'L'] }] });

    expect(counted).toHaveLength(1);
  });

  it('is shown again, at the price and SKU of its product, once it is the product without options', async () => {
    const small = idOf('S');
    await save({ sku: 'POLO', variants: [{ id: small, isHidden: true, price: 3000, sku: 'OLD' }] });

    const { product } = await save({ optionGroups: [], becomes: [{ variantId: small, optionValues: [] }] });

    expect(product.variants).toMatchObject([{ id: small, isHidden: false, price: 2500, sku: 'POLO' }]);
  });

  it('takes no edit of the same save once it is the product without options', async () => {
    const small = idOf('S');
    const variants = [{ id: small, isHidden: true, price: 3000 }];

    const { product } = await save({ optionGroups: [], becomes: [{ variantId: small, optionValues: [] }], variants });

    expect(product.variants).toMatchObject([{ id: small, isHidden: false, price: 2500 }]);
  });

  it('stays hidden, at its own price, as another option', async () => {
    const small = idOf('S');
    await save({ variants: [{ id: small, isHidden: true, price: 3000 }] });

    const optionGroups = [{ name: 'Taille', values: ['38'] }];
    const { product } = await save({ optionGroups, becomes: [{ variantId: small, optionValues: ['38'] }] });

    expect(product.variants).toMatchObject([{ id: small, isHidden: true, price: 3000 }]);
  });

  it('is named beside the code for GraphQL clients', () => {
    const inTheWay = [{ variantId: '4', name: 'Shirt - S', units: FORTY }];

    expect(new CatalogApiError(new OptionHasStockError(inTheWay)).extensions).toEqual({
      code: 'catalog.option-has-stock',
      inTheWay,
    });
  });
});

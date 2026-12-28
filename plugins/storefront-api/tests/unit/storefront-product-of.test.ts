import type { PackedProduct, PackPosition, VisibleProduct } from '@cod/plugin-catalog';
import { storefrontProductSchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { storefrontPackOf } from '../../infrastructure/storefront-pack-of';
import { storefrontProductOf } from '../../infrastructure/storefront-product-of';

const sizeOf = (id: string, name: string, stock: { soldOut: boolean; orderable: boolean }) => ({
  ...{ id, name, sku: name, price: 900, oldPrice: null, optionValues: [name] },
  ...{ featuredAssetId: null, featuredAssetPreview: null },
  ...stock,
});

describe('the product a storefront reads', () => {
  it('says of each size whether it is sold out and whether it can still be ordered', () => {
    const product = {
      ...{ id: '1', slug: 'shirt', title: 'Shirt', description: null, metaTitle: null, metaDescription: null },
      ...{ featuredAsset: null, assets: [], soldOut: false, orderable: true },
      optionGroups: [{ id: '10', name: 'Size', values: ['S', 'M', 'L'].map((name) => ({ id: name, name })) }],
      variants: [
        sizeOf('41', 'S', { soldOut: false, orderable: true }),
        sizeOf('42', 'M', { soldOut: true, orderable: false }),
        sizeOf('43', 'L', { soldOut: true, orderable: true }),
      ],
    } as unknown as VisibleProduct;

    const { variants } = storefrontProductSchema.parse(storefrontProductOf(product, new Map()));

    expect(variants.map(({ soldOut, orderable }) => [soldOut, orderable])).toEqual([
      [false, true],
      [true, false],
      [true, true],
    ]);
  });
});

describe('the pack a storefront reads', () => {
  const choice = (variantId: string) => ({ variantId, unitsNeeded: 7, listPrice: 123_457 });
  const CAPS: PackPosition = {
    position: 1,
    productId: '5',
    quantity: 2,
    isOpen: true,
    choices: [choice('51'), choice('52')],
  };
  const variant = (id: string, value: string, stock = { soldOut: false, orderable: true }) => ({
    ...{ id, optionValues: [value, 'XL'], featuredAssetPreview: null },
    ...stock,
  });
  const cap = {
    ...{ id: '5', title: 'Cap' },
    variants: [variant('51', 'Red'), variant('52', 'Blue', { soldOut: true, orderable: false }), variant('53', 'Gone')],
  } as unknown as PackedProduct;
  const packed = new Map([['5', cap]]);

  it('names each product, its units and the choices it allows, and nothing of price or stock', () => {
    expect(storefrontPackOf([CAPS], packed)).toEqual({
      positions: [
        {
          position: 1,
          productName: 'Cap',
          quantity: 2,
          choices: [
            { variantId: '51', label: 'Red · XL', imagePath: null, soldOut: false, orderable: true },
            { variantId: '52', label: 'Blue · XL', imagePath: null, soldOut: true, orderable: false },
          ],
        },
      ],
    });
  });

  it('holds nothing once one of its products is gone', () => {
    expect(storefrontPackOf([CAPS, { ...CAPS, position: 2, productId: '6' }], packed)).toEqual({ positions: [] });
  });

  it.each([
    ['cannot be packed', [], false],
    ['can be packed', [CAPS], true],
  ])('a variant whose pack %s says whether it can be ordered', (_name, positions, orderable) => {
    const product = {
      ...{ id: '1', slug: 'pack', title: 'Pack', description: null, metaTitle: null, metaDescription: null },
      ...{ featuredAsset: null, assets: [], optionGroups: [] },
      variants: [sizeOf('90', 'Pack', { soldOut: false, orderable: true })],
    } as unknown as VisibleProduct;

    const [sold] = storefrontProductOf(product, new Map([['90', storefrontPackOf(positions, packed)]])).variants;

    expect(sold?.orderable).toBe(orderable);
    expect(sold?.pack?.positions).toHaveLength(positions.length);
  });
});

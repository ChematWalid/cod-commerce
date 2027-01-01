import type { VisibleProduct } from '@cod/plugin-catalog';
import { type StorefrontPack, storefrontProductSchema } from '@cod/shared';
import { describe, expect, it } from 'vitest';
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
  const CAPS: StorefrontPack['positions'][number] = {
    position: 1,
    productName: 'Cap',
    quantity: 2,
    choices: [{ variantId: '51', label: 'Red · XL', imagePath: null, soldOut: false, orderable: true }],
  };

  it.each([
    ['cannot be packed', [], false],
    ['can be packed', [CAPS], true],
  ])('a variant whose pack %s says whether it can be ordered', (_name, positions, orderable) => {
    const product = {
      ...{ id: '1', slug: 'pack', title: 'Pack', description: null, metaTitle: null, metaDescription: null },
      ...{ featuredAsset: null, assets: [], optionGroups: [] },
      variants: [sizeOf('90', 'Pack', { soldOut: false, orderable: true })],
    } as unknown as VisibleProduct;

    const [sold] = storefrontProductOf(product, new Map([['90', { positions }]])).variants;

    expect(sold?.orderable).toBe(orderable);
    expect(sold?.pack?.positions).toHaveLength(positions.length);
  });
});

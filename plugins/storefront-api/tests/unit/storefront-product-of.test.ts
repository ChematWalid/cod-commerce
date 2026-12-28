import type { VisibleProduct } from '@cod/plugin-catalog';
import { storefrontProductSchema } from '@cod/shared';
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

    const { variants } = storefrontProductSchema.parse(storefrontProductOf(product));

    expect(variants.map(({ soldOut, orderable }) => [soldOut, orderable])).toEqual([
      [false, true],
      [true, false],
      [true, true],
    ]);
  });
});

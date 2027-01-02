import type { ProductVariant, RequestContext, ProductVariantService } from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { namedGoodsOf, type VariantFacts, variantKeyOf } from '../../infrastructure/cod-order-dispatch.reader';
import { VariantNamesReader } from '../../infrastructure/vendure/variant-names.reader';

const LINE = { storeId: '5', variantId: '31', productId: '7', quantity: 2 };
const TODAY = new Map([[variantKeyOf(LINE), { name: 'Shirt - S', productId: 7 } as unknown as VariantFacts]]);

describe('the name on an order line', () => {
  it('is the one it was written with, and the one of today on a line from before names were kept', () => {
    const labels = ['Shirt', null].map((variantName) => namedGoodsOf({ ...LINE, variantName }, TODAY).label);

    expect(labels).toEqual(['Shirt', 'Shirt - S']);
  });

  it('is written in the language of the store, else in any the variant has', async () => {
    const variants = [
      {
        id: 31,
        translations: [
          { languageCode: 'en', name: 'Shirt' },
          { languageCode: 'ar', name: 'قميص' },
        ],
      },
      { id: 32, translations: [{ languageCode: 'en', name: 'Cap' }] },
    ] as unknown as ProductVariant[];
    const service = { findByIds: () => Promise.resolve(variants) };
    const ctx = { channel: { defaultLanguageCode: 'ar' } } as unknown as RequestContext;

    const nameOf = await new VariantNamesReader(service as unknown as ProductVariantService).of(ctx, ['31', '32']);

    expect(['31', '32', '33'].map(nameOf)).toEqual(['قميص', 'Cap', null]);
  });
});

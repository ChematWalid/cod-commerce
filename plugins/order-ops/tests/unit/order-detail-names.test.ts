import { describe, expect, it } from 'vitest';
import { itemViewsOf } from '../../domain/detail/read-model';
import type { StoredEditItem } from '../../domain/edit/cart';

describe('the name of a line on the order page', () => {
  it('is the one it was ordered with, whatever the variant is called by now', () => {
    const packed = { variantId: '11', productId: '6', quantity: 1, shareTotal: 2000, variantName: 'Cap - Red' };
    const line: StoredEditItem = {
      ...{
        variantId: '10',
        productId: '5',
        quantity: 1,
        unitPrice: 2000,
        totalPrice: 2000,
        offerIds: [],
        kind: 'cart',
      },
      ...{ originalUnitPrice: 2000, giftOfferId: null, addonOfferId: null, parentVariantId: null, contents: null },
      ...{ variantName: 'Shirt', packed: [packed] },
    };
    const names = new Map(['10', '11'].map((id) => [id, { name: 'Renamed', sku: 'NEW' }]));

    const [view] = itemViewsOf([line], { names, packProductIds: new Set() });

    expect([view?.name, view?.components]).toEqual([
      'Shirt',
      [{ variantId: '11', productId: '6', quantity: 1, shareTotal: 2000, name: 'Cap - Red', sku: 'NEW' }],
    ]);
  });
});

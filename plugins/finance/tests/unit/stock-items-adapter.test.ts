import type { StockItemLookup } from '@cod/plugin-inventory';
import { describe, expect, it, vi } from 'vitest';
import { StockItemsAdapter } from '../../infrastructure/stock-items.adapter';
import { CALLER } from '../fakes/wallet-world';

describe('whether the business has the item of a purchase', () => {
  it('is what inventory says of a variant in its store, and of a packaging in its store', async () => {
    const has = vi.fn(() => Promise.resolve(true));
    const hasPackaging = vi.fn(() => Promise.resolve(false));
    const items = new StockItemsAdapter({ has, hasPackaging } as unknown as StockItemLookup);

    expect(await items.has(CALLER.scope, '5', { itemType: 'variant', itemId: '42' })).toBe(true);
    expect(await items.has(CALLER.scope, '5', { itemType: 'package', itemId: '42' })).toBe(false);

    expect(has.mock.calls).toEqual([[CALLER.scope, { storeId: '5', variantId: '42' }]]);
    expect(hasPackaging.mock.calls).toEqual([[CALLER.scope, '5', '42']]);
  });
});

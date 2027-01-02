import type { TenantScope } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { MissingCostsListService } from '../../application/missing-costs-list.service';
import type { MissingCost, MissingPackagingCost } from '../../domain/ports/order-costs.port';

const SCOPE = { businessId: '1' } as TenantScope;
const GAP = { name: 'Red', orders: 1, lostUnits: 0, missing: 1, price: null };
const SHIRT: MissingCost = {
  ...{ ...GAP, storeId: '11', variantId: '42', productId: '4', title: 'Shirt', sku: 'S', units: 2, isCounted: true },
};
const BOX: MissingPackagingCost = { ...GAP, storeId: '12', packagingId: '51', name: 'Box' };

describe('the list of what lacks a buy price', () => {
  it('names the store of each row and says where the member may fill it in', async () => {
    const service = new MissingCostsListService(
      { newestFirst: () => Promise.resolve([SHIRT]) },
      { all: () => Promise.resolve([BOX]) },
    );
    const sight = {
      ...{ storeIds: ['11', '12'], from: undefined, before: undefined, changeableStoreIds: new Set(['11']) },
      archivedStoreIds: new Set(['12']),
      storeNames: new Map([
        ['11', 'Main'],
        ['12', 'Old'],
      ]),
    };

    const { items, packagings } = await service.page(SCOPE, sight, { limit: 50 });

    expect(items).toEqual([{ ...SHIRT, storeName: 'Main', isStoreArchived: false, mayFill: true }]);
    expect(packagings).toEqual([{ ...BOX, storeName: 'Old', isStoreArchived: true, mayFill: false }]);
  });
});

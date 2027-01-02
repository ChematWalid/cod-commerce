import { toBusinessId } from '@cod/shared';
import { describe, expect, it, vi } from 'vitest';
import { StoreCarrierProducts } from '../../../infrastructure/adapter-kit/store-carrier-products';
import type { CarrierProductRepository } from '../../../infrastructure/carrier-product.repository';

const OWNER = { storeId: '3', accountId: '7' };
const MAKER = { ...OWNER, loginStamp: 'login-1' };

/** The kit's products over one store, `3` of business 5. */
function world({ isServed = true } = {}) {
  const idsOf = vi.fn<CarrierProductRepository['idsOf']>(() => Promise.resolve(new Map([['1', 'product-1']])));
  const save = vi.fn<CarrierProductRepository['save']>(() => Promise.resolve('product-1'));
  const products = new StoreCarrierProducts(
    { findById: (id) => Promise.resolve(isServed && id === '3' ? ({ businessId: '5' } as never) : null) },
    { of: (businessId) => Promise.resolve({ businessId } as never) },
    { idsOf, save },
  );
  return { idsOf, save, products };
}

describe('StoreCarrierProducts', () => {
  it("reads and keeps ids in the scope of the store's business, for the account it is given", async () => {
    // Arrange
    const { idsOf, save, products } = world();
    const scope = { businessId: toBusinessId('5') };

    // Act
    const known = await products.idsOf(OWNER, ['1', '2']);
    const stored = await products.save(MAKER, '1', 'product-2');

    // Assert
    expect(known).toEqual(new Map([['1', 'product-1']]));
    expect(stored).toBe('product-1');
    expect(idsOf).toHaveBeenCalledWith(scope, '7', ['1', '2']);
    expect(save).toHaveBeenCalledWith(scope, {
      carrierAccountId: '7',
      loginStamp: 'login-1',
      variantId: '1',
      carrierProductId: 'product-2',
    });
  });

  it('answers nothing for a store that is not served, and touches no row', async () => {
    // Arrange
    const { idsOf, save, products } = world({ isServed: false });

    // Act
    const answers = [await products.idsOf(OWNER, ['1']), await products.save(MAKER, '1', 'product-1')];

    // Assert
    expect(answers).toEqual([null, null]);
    expect([idsOf.mock.calls, save.mock.calls]).toEqual([[], []]);
  });
});

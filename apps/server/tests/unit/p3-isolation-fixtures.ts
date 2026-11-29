import type { StorefrontHoldings } from '../isolation/cases/storefront-types';

/** Synthetic holdings of business `label`'s stores, for the unit tests of the P3 storefront matrix. */
export const holdingsOf = (label: 'A' | 'B'): StorefrontHoldings => ({
  businessId: label === 'A' ? '7100000000000000000' : '7200000000000000000',
  storeId: label === 'A' ? '7100000000000000001' : '7200000000000000002',
  names: [`Product ${label}`],
  productSlug: `product-${label.toLowerCase()}`,
  productName: `Product ${label}`,
  searchTerm: `term${label}`,
  collectionSlug: `collection-${label.toLowerCase()}`,
  productId: label === 'A' ? '11' : '21',
  variantId: label === 'A' ? '12' : '22',
  siblingStoreId: label === 'A' ? '7100000000000000003' : '7200000000000000004',
});

import type { ParcelInput } from '@cod/shared';

/** One home parcel to Bab Ezzouar; every value is synthetic. */
export const parcelOf = (over: Partial<ParcelInput> = {}): ParcelInput => ({
  reference: '9001',
  orderNumber: 'A-1',
  storeId: '3',
  recipient: {
    name: 'Synthetic Buyer Name',
    phoneE164: '+213555000001',
    wilayaCode: '16',
    communeOns: 1630,
    address: 'Cité synthetique 1',
  },
  deliveryType: 'home',
  collect: 4500,
  note: '',
  openingAllowed: false,
  items: [{ variantId: '1', label: 'Montre', quantity: 2 }],
  weightGrams: 1200,
  exchangeOf: null,
  ...over,
});

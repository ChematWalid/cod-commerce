import type { ParcelInput } from '@cod/shared';
import { parcelInputOf } from '../../../domain/parcel-input';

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

const packedProduct = (variantId: string, productId: string, label: string, quantity: number) => ({
  variantId,
  productId,
  label,
  quantity,
});
const productWeighing = (weightGrams: number) => ({ allowParcelOpening: true, nameInDelivery: null, weightGrams });

/** The parcel of an order of two packs, each of two shirts and a cap and weighing 1.3 kg. */
export function packParcelOf(): ParcelInput {
  const { reference, orderNumber, storeId, recipient, deliveryType, collect } = parcelOf();
  const components = [packedProduct('72', '3', 'Shirt', 4), packedProduct('9', '4', 'Cap', 2)];
  return parcelInputOf({
    reference,
    account: { openingAllowed: true, writeOpeningNote: false },
    products: new Map([
      ['5', productWeighing(1_300)],
      ['3', productWeighing(200)],
      ['4', productWeighing(100)],
    ]),
    exchange: null,
    order: {
      ...{ id: '1', orderId: '1', storeId, orderNumber, recipient, deliveryType, collect, status: 'Confirmed' },
      ...{ carrierAccountId: '7', assigneeId: null, buyerNote: null, exchange: null },
      items: [{ ...packedProduct('80', '5', 'Summer pack', 2), components }],
    },
  });
}

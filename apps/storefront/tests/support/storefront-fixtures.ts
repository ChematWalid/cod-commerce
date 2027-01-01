import {
  type PublicOrderAccepted,
  type PublicQuote,
  publicQuoteSchema,
  type StorefrontCollection,
  type StorefrontPack,
  type StorefrontProduct,
  type StorefrontProductCard,
  type StorefrontStore,
  storefrontStoreSchema,
} from '@cod/shared';
import type { VerifiedTenant } from '../../src/tenancy/verified-tenant';

/** A synthetic active store; `overrides` changes single fields. */
export function storeFixture(overrides: Partial<StorefrontStore> = {}): StorefrontStore {
  return storefrontStoreSchema.parse({
    storeId: '1001',
    businessId: '1',
    name: 'Demo Store',
    description: 'Everything for the home',
    logoPath: null,
    language: 'ar',
    direction: 'rtl',
    primaryHost: 'demo.localhost',
    showAddressField: true,
    soldOutBehavior: 'keep',
    status: 'active',
    ...overrides,
  });
}

/** A verified tenant for loader and section tests; production code only gets one from the verifier. */
export function tenantFixture(store: StorefrontStore = storeFixture()): VerifiedTenant {
  return { storeId: store.storeId, locale: store.language, store } as unknown as VerifiedTenant;
}

export function cardFixture(overrides: Partial<StorefrontProductCard> = {}): StorefrontProductCard {
  return {
    id: '5001',
    slug: 'kettle',
    name: 'Steel Kettle',
    price: 3500,
    oldPrice: null,
    imagePath: 'b/1/s/1001/preview/kettle.jpg',
    soldOut: false,
    ...overrides,
  };
}

export function collectionFixture(overrides: Partial<StorefrontCollection> = {}): StorefrontCollection {
  return {
    id: '7001',
    slug: 'kitchen',
    title: 'Kitchen',
    description: 'Pots and pans',
    imagePath: 'http://api.internal:3000/assets/b/1/s/1001/preview/kitchen.jpg',
    ...overrides,
  };
}

/** A product with two colours: red (in stock, 2500 DA) and blue (sold out, 2700 DA, its own image). */
export function productFixture(overrides: Partial<StorefrontProduct> = {}): StorefrontProduct {
  return {
    id: '5002',
    slug: 'scarf',
    name: 'Wool Scarf',
    description: 'Warm and soft',
    images: [{ path: 'b/1/s/1001/preview/scarf.jpg', alt: 'Wool Scarf' }],
    optionGroups: [
      {
        code: 'color',
        name: 'Colour',
        options: [
          { code: 'red', name: 'Red' },
          { code: 'blue', name: 'Blue' },
        ],
      },
    ],
    variants: [
      {
        id: '6001',
        sku: 'SC-R',
        price: 2500,
        oldPrice: 3000,
        optionCodes: ['red'],
        imagePath: null,
        soldOut: false,
        orderable: true,
        pack: null,
      },
      {
        id: '6002',
        sku: 'SC-B',
        price: 2700,
        oldPrice: null,
        optionCodes: ['blue'],
        imagePath: 'b/1/s/1001/preview/scarf-blue.jpg',
        soldOut: true,
        orderable: false,
        pack: null,
      },
    ],
    metaTitle: '',
    metaDescription: '',
    ...overrides,
  };
}

export const packChoiceFixture = (
  variantId: string,
  label: string,
  overrides: Partial<StorefrontPack['positions'][number]['choices'][number]> = {},
) => ({ variantId, label, imagePath: null, soldOut: false, orderable: true, ...overrides });

export const SOLD_OUT = { soldOut: true, orderable: false } as const;

export function packFixture(): StorefrontPack {
  return {
    positions: [
      {
        position: 0,
        productName: 'Cap',
        quantity: 2,
        choices: [
          packChoiceFixture('71', 'Red'),
          packChoiceFixture('72', 'Blue'),
          packChoiceFixture('73', 'Green', SOLD_OUT),
        ],
      },
      {
        position: 1,
        productName: 'Shirt',
        quantity: 1,
        choices: [packChoiceFixture('81', 'S'), packChoiceFixture('82', 'M')],
      },
      { position: 2, productName: 'Mug', quantity: 3, choices: [packChoiceFixture('71', 'Red')] },
    ],
  };
}

/** A synthetic public cart quote that `publicQuoteSchema` accepts; `overrides` changes single fields. */
export function publicQuoteFixture(overrides: Partial<PublicQuote> = {}): PublicQuote {
  return publicQuoteSchema.parse({
    currency: 'DZD',
    lines: [
      {
        key: 'l1',
        productId: '5001',
        variantId: '6001',
        quantity: 2,
        originalPrice: 2500,
        unitPrice: 2500,
        totalPrice: 5000,
        discounts: [],
      },
    ],
    discounts: [],
    subtotal: 5000,
    discountTotal: 0,
    delivery: {
      resolved: true,
      fee: 600,
      overweightFee: 0,
      waived: false,
      price: 600,
      freeShipping: false,
      speed: null,
    },
    total: 5600,
    savings: 0,
    nudge: null,
    applied: [],
    skipped: [],
    rejectedCodes: [],
    rejectedAddons: [],
    suggestions: [],
    quoteToken: 'token-fixture',
    expiresAt: '2026-11-28T10:15:00.000Z',
    available: true,
    orderPricingMode: 'quote',
    lineProblems: [],
    ...overrides,
  });
}

/** {@link publicQuoteFixture} with single fields of its delivery block replaced. */
export function quoteWithDelivery(delivery: Partial<PublicQuote['delivery']>): PublicQuote {
  const quote = publicQuoteFixture();
  return { ...quote, delivery: { ...quote.delivery, ...delivery } };
}

/** A synthetic accepted order of {@link publicQuoteFixture}'s cart; `overrides` changes single fields. */
export function acceptedOrderFixture(overrides: Partial<PublicOrderAccepted> = {}): PublicOrderAccepted {
  return {
    id: 'mock-1',
    status: 'pending',
    total: 5600,
    shippingPrice: 600,
    subtotal: 5000,
    discountTotal: 0,
    discounts: [],
    orderClient: { name: 'Amina Buyer', phone: '+213555123456', provinceCode: '16', townOns: '1601' },
    orderItems: [{ variantId: '6001', quantity: 2, unitPrice: 2500, totalPrice: 5000 }],
    track: null,
    ...overrides,
  };
}

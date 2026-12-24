import { describe, expect, it } from 'vitest';
import { hashOf, parcelInputOf, type ParcelSources } from '../../domain/parcel-input';
import { PARCEL_TEXTS } from '../../domain/parcel-texts';

const item = (productId: string | null, label: string | null = 'Red / M') => ({
  variantId: '71',
  productId,
  label,
  quantity: 2,
});
const facts = (more: object = {}) => ({ allowParcelOpening: true, nameInDelivery: null, weightGrams: 300, ...more });

const sources = (more: Partial<ParcelSources> = {}): ParcelSources => ({
  reference: 'r1',
  account: { openingAllowed: true, writeOpeningNote: true },
  products: new Map([['3', facts()]]),
  exchange: null,
  ...more,
  order: {
    id: '1001',
    orderId: '5',
    storeId: '11',
    orderNumber: '#00000007',
    status: 'Confirmed',
    carrierAccountId: '7',
    assigneeId: null,
    buyerNote: 'Call first',
    exchange: null,
    recipient: { name: 'Amina', phoneE164: '+213555000001', wilayaCode: '16', communeOns: 1601, address: null },
    deliveryType: 'home',
    collect: 9_600,
    items: [item('3')],
    ...more.order,
  },
});
const orderWith = (more: Partial<ParcelSources['order']>) => ({ ...sources().order, ...more });

describe('parcelInputOf (D5107, #509)', () => {
  it('carries the order as it is now, and no exchange', () => {
    expect(parcelInputOf(sources())).toEqual({
      reference: 'r1',
      orderNumber: '#00000007',
      storeId: '11',
      recipient: { name: 'Amina', phoneE164: '+213555000001', wilayaCode: '16', communeOns: 1601, address: null },
      deliveryType: 'home',
      collect: 9_600,
      note: 'Ouverture du colis : autorisée. Call first',
      openingAllowed: true,
      items: [{ variantId: '71', label: 'Red / M', quantity: 2 }],
      weightGrams: 600,
      exchangeOf: null,
    });
  });

  const parcel = { reference: 'r0', trackingNumber: 'T-1', carrierParcelId: 'c-1' };
  const exchange = { parcel, returned: [{ productId: '3', label: 'Blue / S', quantity: 1 }], goodsValue: 4_500 };

  it('names the parcel an exchange gives back, its goods and the new value, which makes it another parcel', () => {
    const input = parcelInputOf(sources({ exchange }));

    const members = { exchangeOf: parcel, exchangeGoods: 'Blue / S x1', goodsValue: 4_500 };
    expect(input).toEqual({ ...parcelInputOf(sources()), ...members });
    expect(hashOf(input)).not.toBe(hashOf(parcelInputOf(sources())));
  });

  it('gives an ordinary parcel neither member of an exchange, so its hash does not change', () => {
    const input = parcelInputOf(sources());

    expect(Object.keys(input)).not.toContain('exchangeGoods');
    expect(Object.keys(input)).not.toContain('goodsValue');
    expect(Object.keys(input).at(-1)).toBe('exchangeOf');
  });

  it('collects what the order says, whatever the goods are worth', () => {
    const order = orderWith({ collect: 0 });

    expect(parcelInputOf(sources({ exchange, order })).collect).toBe(0);
  });

  it('labels what comes back as items are labelled', () => {
    const products = new Map([['3', facts({ nameInDelivery: 'Scarf' })]]);
    const returned = [...exchange.returned, { productId: null, label: null, quantity: 2 }];

    const input = parcelInputOf(sources({ products, exchange: { ...exchange, returned } }));

    expect(input.exchangeGoods).toBe(`Scarf x1, ${PARCEL_TEXTS.unnamedItem} x2`);
  });

  it.each<[string, Partial<ParcelSources>]>([
    ['the account refuses', { account: { openingAllowed: false, writeOpeningNote: true } }],
    ['a product refuses', { products: new Map([['3', facts({ allowParcelOpening: false })]]) }],
    ['a product is gone', { products: new Map() }],
    ['a line lost its product', { order: orderWith({ items: [item('3'), item(null)] }) }],
  ])('forbids opening when %s, and the note says so', (_case, more) => {
    const input = parcelInputOf(sources(more));

    expect(input.openingAllowed).toBe(false);
    expect(input.note).toBe('Ouverture du colis : non autorisée. Call first');
  });

  it('writes no opening line for an account that does not ask for one', () => {
    const account = { openingAllowed: true, writeOpeningNote: false };

    expect(parcelInputOf(sources({ account })).note).toBe('Call first');
    expect(parcelInputOf(sources({ account, order: orderWith({ buyerNote: null }) })).note).toBe('');
  });

  it('names a line by its delivery name, else its variant, else a neutral word', () => {
    const products = new Map([
      ['3', facts({ nameInDelivery: 'Clothes' })],
      ['4', facts()],
    ]);
    const items = [item('3'), item('4'), item('4', null)];

    const input = parcelInputOf(sources({ products, order: orderWith({ items }) }));

    expect(input.items.map(({ label }) => label)).toEqual(['Clothes', 'Red / M', 'Article']);
  });

  it('gives no weight when one is unknown, and the order id when it has no number', () => {
    const products = new Map([
      ['3', facts()],
      ['4', facts({ weightGrams: null })],
    ]);
    const order = orderWith({ items: [item('3'), item('4')], orderNumber: null });

    expect(parcelInputOf(sources({ products, order }))).toMatchObject({ weightGrams: null, orderNumber: '1001' });
  });

  it('hashes to the same value until something the carrier is told changes', () => {
    const hash = hashOf(parcelInputOf(sources()));

    expect(hashOf(parcelInputOf(sources()))).toBe(hash);
    expect(hashOf(parcelInputOf(sources({ order: orderWith({ collect: 9_601 }) })))).not.toBe(hash);
  });
});

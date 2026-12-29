import { describe, expect, it } from 'vitest';
import { payloadOf } from '../../domain/parcel-payload';
import { packParcelOf, parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';

const ROUTE = { from: 'Oran', wilaya: 'Alger', commune: 'Bab Ezzouar', stopdeskId: null };

describe('payloadOf', () => {
  it('writes a home parcel with the names of the carrier and the phone as typed at home', () => {
    // Act
    const payload = payloadOf(parcelOf(), ROUTE);

    // Assert
    expect(payload).toEqual({
      order_id: '9001',
      from_wilaya_name: 'Oran',
      firstname: 'Synthetic',
      familyname: 'Buyer Name',
      contact_phone: '0555000001',
      address: 'Cité synthetique 1',
      to_commune_name: 'Bab Ezzouar',
      to_wilaya_name: 'Alger',
      product_list: 'Montre x2',
      price: 4500,
      do_insurance: false,
      declared_value: 4500,
      length: 0,
      width: 0,
      height: 0,
      weight: 2,
      freeshipping: true,
      is_stopdesk: false,
      has_exchange: false,
    });
  });

  it("names the products of a pack, and weighs the pack's own weight", () => {
    expect(payloadOf(packParcelOf(), ROUTE)).toMatchObject({ product_list: 'Cap x2, Shirt x4', weight: 3 });
  });

  it('names the centre of a desk parcel', () => {
    // Act
    const payload = payloadOf(parcelOf({ deliveryType: 'desk' }), { ...ROUTE, stopdeskId: 161 });

    // Assert
    expect(payload).toMatchObject({ is_stopdesk: true, stopdesk_id: 161 });
  });

  it('fills what the order lacks: a second name, an address and a weight', () => {
    // Arrange
    const { recipient } = parcelOf();

    // Act
    const payload = payloadOf(
      parcelOf({ recipient: { ...recipient, name: ' Buyer ', address: null }, weightGrams: null }),
      ROUTE,
    );

    // Assert
    expect(payload).toMatchObject({ firstname: 'Buyer', familyname: 'Buyer', address: 'Bab Ezzouar', weight: 0 });
  });

  it('sends an exchange with the goods to take back and what the new ones are worth, even when nothing is collected', () => {
    // Arrange
    const exchangeOf = { reference: '8000', trackingNumber: 'yal-0', carrierParcelId: null };

    // Act
    const described = payloadOf(
      parcelOf({
        exchangeOf,
        exchangeGoods: [
          { label: 'Montre', quantity: 1 },
          { label: 'Sac', quantity: 2 },
        ],
        collect: 0,
        goodsValue: 4500,
      }),
      ROUTE,
    );
    const bare = payloadOf(parcelOf({ exchangeOf }), ROUTE);

    // Assert
    expect(described).toMatchObject({
      ...{ has_exchange: true, product_to_collect: 'Montre x1, Sac x2' },
      ...{ price: 0, declared_value: 4500, freeshipping: true },
    });
    expect(bare).toMatchObject({ has_exchange: true, product_to_collect: 'yal-0', price: 4500, declared_value: 4500 });
  });

  it('puts the note after the products', () => {
    // Arrange
    const item = { variantId: '2', label: 'Bracelet', quantity: 1 };

    // Act
    const payload = payloadOf(parcelOf({ note: 'Sonner', items: [...parcelOf().items, item] }), ROUTE);

    // Assert
    expect(payload.product_list).toBe('Montre x2, Bracelet x1. Sonner');
  });

  it('makes the buyer pay exactly what is to be collected, over 100 orders', () => {
    // Arrange
    const amounts = Array.from({ length: 100 }, (_, index) => index * 1_499);

    // Act
    const payloads = amounts.map((collect) => payloadOf(parcelOf({ collect }), ROUTE));

    // Assert
    expect(payloads.map(({ price }) => price)).toEqual(amounts);
    expect(payloads.every(({ freeshipping }) => freeshipping)).toBe(true);
  });
});

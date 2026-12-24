import { describe, expect, it } from 'vitest';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { payloadOf, variantsOf } from '../../domain/order-payload';

const PLACE = { wilaya: 16, commune: 31, communeName: 'Bab ezzouar' };
const LINES = [{ product_id: 'p-1', quantity: 2, logistical_description: 'Montre' }];

describe('payloadOf', () => {
  it('writes a home order with the whole amount to collect and our reference', () => {
    expect(payloadOf(parcelOf(), PLACE, LINES)).toEqual({
      wilaya: 16,
      commune: 31,
      destination_text: 'Cité synthetique 1',
      customer_name: 'Synthetic Buyer Name',
      customer_phone: '+213555000001',
      product_price: 4500,
      delivery_type: 1,
      express: false,
      products: LINES,
      source: 4,
      external_order_id: '9001',
    });
  });

  it('sends a desk order as type 2, with the note, and the commune for a missing address', () => {
    // Arrange
    const { recipient } = parcelOf();
    const parcel = parcelOf({ deliveryType: 'desk', note: 'Sonner', recipient: { ...recipient, address: null } });

    // Act
    const payload = payloadOf(parcel, PLACE, LINES);

    // Assert
    expect(payload).toMatchObject({ delivery_type: 2, note_to_driver: 'Sonner', destination_text: 'Bab ezzouar' });
  });

  it('collects exactly what is asked, over 100 orders', () => {
    // Arrange
    const amounts = Array.from({ length: 100 }, (_, index) => index * 1_499);

    // Act
    const prices = amounts.map((collect) => payloadOf(parcelOf({ collect }), PLACE, LINES).product_price);

    // Assert
    expect(prices).toEqual(amounts);
  });
});

describe('variantsOf', () => {
  it('adds up a variant that is on two lines', () => {
    // Arrange
    const item = (variantId: string, quantity: number) => ({ variantId, label: `L${variantId}`, quantity });

    // Act and assert
    expect(variantsOf([item('1', 2), item('2', 1), item('1', 3)])).toEqual([item('1', 5), item('2', 1)]);
  });
});

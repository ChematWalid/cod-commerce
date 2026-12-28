import { describe, expect, it } from 'vitest';
import { packParcelOf, parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { payloadOf } from '../../domain/parcel-payload';

const ROUTE = { wilayaId: 'w', communeId: 'c', hubId: null, stateId: 's', customerId: 'u' };
const itemOf = (label: string) => ({ variantId: '1', label, quantity: 1 });

describe('payloadOf', () => {
  it("writes a home parcel with the carrier's ids and an international phone", () => {
    expect(payloadOf(parcelOf(), ROUTE)).toEqual({
      customer: { customerId: 'u', name: 'Synthetic Buyer Name', phone: { number1: '+213555000001' } },
      deliveryAddress: { cityTerritoryId: 'w', districtTerritoryId: 'c', street: 'Cité synthetique 1' },
      orderedProducts: [{ productName: 'Montre', unitPrice: 0, quantity: 2, stockType: 'none' }],
      deliveryType: 'home',
      description: 'Montre x2',
      amount: 4500,
      stateId: 's',
      weight: { weight: 1.2 },
      externalId: '9001',
    });
  });

  it("names the products of a pack, and weighs the pack's own weight", () => {
    expect(payloadOf(packParcelOf(), ROUTE)).toMatchObject({
      orderedProducts: [
        { productName: 'Cap', quantity: 2 },
        { productName: 'Shirt', quantity: 4 },
      ],
      description: 'Cap x2, Shirt x4',
      weight: { weight: 2.6 },
    });
  });

  it('names the desk of a desk parcel', () => {
    expect(payloadOf(parcelOf({ deliveryType: 'desk' }), { ...ROUTE, hubId: 'h' })).toMatchObject({
      hubId: 'h',
      deliveryType: 'pickup-point',
    });
  });

  it('leaves out an address and a weight it does not know', () => {
    // Arrange
    const { recipient } = parcelOf();

    // Act
    const payload = payloadOf(parcelOf({ recipient: { ...recipient, address: null }, weightGrams: null }), ROUTE);

    // Assert
    expect(payload).not.toHaveProperty('weight');
    expect(payload.deliveryAddress).not.toHaveProperty('street');
  });

  it('cuts long texts instead of losing the parcel, and keeps the note', () => {
    // Arrange
    const { recipient } = parcelOf();
    const long = parcelOf({
      recipient: { ...recipient, name: 'n'.repeat(150) },
      items: [itemOf('a|b'), itemOf('p'.repeat(300))],
      note: 'Sonner',
    });

    // Act
    const { customer, orderedProducts, description } = payloadOf(long, ROUTE);

    // Assert
    expect(customer.name).toHaveLength(100);
    expect(orderedProducts.map(({ productName }) => productName)).toEqual(['a b', 'p'.repeat(100)]);
    expect(description).toHaveLength(250);
    expect(description.endsWith('. Sonner')).toBe(true);
    expect(payloadOf(parcelOf({ note: 'n'.repeat(400) }), ROUTE).description).toHaveLength(250);
  });

  it('never cuts a character in two', () => {
    expect(payloadOf(parcelOf({ items: [itemOf(`${'a'.repeat(99)}😀`)] }), ROUTE).orderedProducts[0]?.productName).toBe(
      'a'.repeat(99),
    );
  });

  it('makes the buyer pay exactly what is to be collected, over 100 orders', () => {
    // Arrange
    const amounts = Array.from({ length: 100 }, (_, index) => index * 1_499);

    // Act and assert
    expect(amounts.map((collect) => payloadOf(parcelOf({ collect }), ROUTE).amount)).toEqual(amounts);
  });
});

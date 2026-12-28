import { describe, expect, it } from 'vitest';
import { paramsOf } from '../../domain/parcel-params';
import { packParcelOf, parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';

const TO = { wilaya: 16, commune: 'Bab Ezzouar' };
const withRecipient = (over: object) => parcelOf({ recipient: { ...parcelOf().recipient, ...over } });

describe('the parameters of a parcel', () => {
  it('sends the whole amount as the price and no fee, so the buyer never pays more (D5700)', () => {
    // Act
    const params = paramsOf(parcelOf({ collect: 4500 }), TO);

    // Assert
    expect(params).toEqual({
      name: 'Buyer Name',
      firstname: 'Synthetic',
      mail: '',
      phone: '0555000001',
      address: 'Cité synthetique 1',
      commune: 'Bab Ezzouar',
      fraisDeLivraison: '0',
      remarque: '',
      stop_desk: '1',
      wilaya: '16',
      product: 'Montre x2',
      price: '4500',
      modeDeLivraison: '1',
      IdCommande: '9001',
    });
  });

  it('names the products of a pack', () => {
    expect(paramsOf(packParcelOf(), TO)).toMatchObject({ product: 'Cap x2 + Shirt x4' });
  });

  it('asks for a desk', () => {
    // Act
    const params = paramsOf(parcelOf({ deliveryType: 'desk' }), TO);

    // Assert
    expect(params['stop_desk']).toBe('2');
  });

  it('sends one product text, since the carrier splits at commas and bars', () => {
    // Arrange
    const items = [
      { variantId: '1', label: 'Robe, bleue', quantity: 1 },
      { variantId: '2', label: 'A|B', quantity: 3 },
    ];

    // Act
    const params = paramsOf(parcelOf({ items }), TO);

    // Assert
    expect(params['product']).toBe('Robe bleue x1 + A B x3');
  });

  it('gives a single name twice, and the commune when there is no address', () => {
    // Act
    const params = paramsOf(withRecipient({ name: ' Amel ', address: null }), TO);

    // Assert
    expect(params).toMatchObject({ firstname: 'Amel', name: 'Amel', address: 'Bab Ezzouar' });
  });

  it('cuts long texts at the documented length, between characters', () => {
    // Arrange
    const long = '😀'.repeat(300);
    const input = withRecipient({ name: `${long} ${long}`, address: long });

    // Act
    const params = paramsOf({ ...input, note: long, items: [{ variantId: '1', label: long, quantity: 1 }] }, TO);

    // Assert
    const { firstname, name, product, address, remarque } = params as Record<string, string>;
    expect([firstname, name]).toEqual(['😀'.repeat(100), '😀'.repeat(100)]);
    expect(product).toBe(`${'😀'.repeat(94)} x1`);
    expect([address, remarque]).toEqual(Array.from({ length: 2 }, () => '😀'.repeat(255)));
  });
});

import { describe, expect, it } from 'vitest';
import { payloadOf } from '../../domain/parcel-payload';
import { packParcelOf, parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';

const ROUTE = { wilayaId: 16, commune: 'Bab Ezzouar', postalCode: '1630' };

describe('payloadOf', () => {
  it('writes a home parcel with the names of the carrier and the phone as typed at home', () => {
    // Act
    const payload = payloadOf(parcelOf({ note: 'Sonner' }), ROUTE);

    // Assert
    expect(payload).toEqual({
      reference: '9001',
      nom_client: 'Synthetic Buyer Name',
      telephone: '0555000001',
      adresse: 'Cité synthetique 1',
      code_postal: '1630',
      commune: 'Bab Ezzouar',
      code_wilaya: 16,
      montant: 4500,
      remarque: 'Sonner',
      produit: 'Montre x2',
      stock: 0,
      type: 1,
      stop_desk: 0,
      weight: 2,
    });
  });

  it("names the products of a pack, and weighs the pack's own weight", () => {
    expect(payloadOf(packParcelOf(), ROUTE)).toMatchObject({ produit: 'Cap x2, Shirt x4', weight: 3 });
  });

  it('marks a desk parcel', () => {
    expect(payloadOf(parcelOf({ deliveryType: 'desk' }), ROUTE)).toMatchObject({ stop_desk: 1 });
  });

  it('gives the commune for a missing address, and leaves out what is not known', () => {
    // Arrange
    const recipient = { ...parcelOf().recipient, address: null };

    // Act
    const payload = payloadOf(parcelOf({ recipient, weightGrams: null }), { ...ROUTE, postalCode: null });

    // Assert
    expect(payload.adresse).toBe('Bab Ezzouar');
    expect(payload).not.toHaveProperty('weight');
    expect(payload).not.toHaveProperty('code_postal');
    expect(payload).not.toHaveProperty('produit_a_recuperer');
  });

  it('sends an exchange with the goods to take back, even when nothing is collected', () => {
    // Arrange
    const exchangeOf = { reference: '8000', trackingNumber: 'ECO0', carrierParcelId: null };

    // Act
    const described = payloadOf(
      parcelOf({ exchangeOf, exchangeGoods: [{ label: 'Montre', quantity: 1 }], collect: 0 }),
      ROUTE,
    );
    const bare = payloadOf(parcelOf({ exchangeOf }), ROUTE);

    // Assert
    expect(described).toMatchObject({ type: 2, produit_a_recuperer: 'Montre x1', montant: 0 });
    expect(bare).toMatchObject({ type: 2, produit_a_recuperer: 'ECO0', montant: 4500 });
  });

  it('cuts every text at the 255 characters the carrier takes, never in the middle of one', () => {
    // Arrange
    const long = `${'x'.repeat(254)}😀`;
    const recipient = { ...parcelOf().recipient, name: long, address: long };
    const exchangeOf = { reference: '8000', trackingNumber: 'ECO0', carrierParcelId: null };
    const items = [{ variantId: '1', label: long, quantity: 1 }];

    // Act
    const payload = payloadOf(parcelOf({ recipient, note: long, items, exchangeOf, exchangeGoods: items }), ROUTE);

    // Assert
    const { nom_client, adresse, remarque, produit, produit_a_recuperer } = payload;
    expect(new Set([nom_client, adresse, remarque])).toEqual(new Set(['x'.repeat(254)]));
    expect(new Set([produit, produit_a_recuperer])).toEqual(new Set([`${'x'.repeat(252)} x1`]));
  });

  it('counts the products it has no room for, and never cuts a quantity', () => {
    const items = Array.from({ length: 10 }, (_, index) => ({
      variantId: String(index),
      label: `Chemise en coton à manches longues ${String(index)}`,
      quantity: 12,
    }));

    const exchangeOf = { reference: '8000', trackingNumber: 'ECO0', carrierParcelId: null };

    const { produit, produit_a_recuperer } = payloadOf(parcelOf({ items, exchangeOf, exchangeGoods: items }), ROUTE);

    const sixAndTheRest = `${items
      .slice(0, 6)
      .map(({ label }) => `${label} x12`)
      .join(', ')}, +4`;
    expect([produit, produit_a_recuperer]).toEqual([sixAndTheRest, sixAndTheRest]);
  });

  it('makes the buyer pay exactly what is to be collected, over 100 orders', () => {
    // Arrange
    const amounts = Array.from({ length: 100 }, (_, index) => index * 1_499);

    // Act
    const payloads = amounts.map((collect) => payloadOf(parcelOf({ collect }), ROUTE));

    // Assert
    expect(payloads.map(({ montant }) => montant)).toEqual(amounts);
  });
});

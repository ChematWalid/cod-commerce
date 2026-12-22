import type { ParcelInput } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { CarrierAdapterRegistry } from '../../application/adapter-registry';
import { CARRIER_CATALOGUE } from '../../domain/catalogue';
import { PRIVATE_COURIER } from '../../infrastructure/private-courier/private-courier.adapter';
import { NO_HTTP } from '../fixtures/no-http';

const ACCOUNT = { accountId: '9', system: 'private-courier', autoValidate: false, credentials: {}, config: {} };

const parcel = (reference: string, orderNumber: string): ParcelInput => ({
  reference,
  orderNumber,
  storeId: '5',
  recipient: { name: 'Synthetic Buyer', phoneE164: '+213550000000', wilayaCode: '16', communeOns: 1601, address: null },
  deliveryType: 'home',
  collect: 2500,
  note: '',
  openingAllowed: true,
  items: [{ variantId: '3', label: 'Lamp', quantity: 1 }],
  weightGrams: null,
  exchangeOf: null,
});

describe('the private courier', () => {
  it('registers under its catalogue system, with one required member field and no network', () => {
    // Arrange
    const registry = new CarrierAdapterRegistry(CARRIER_CATALOGUE);

    // Act
    registry.register(PRIVATE_COURIER);

    // Assert
    expect(registry.find('private-courier')).toBe(PRIVATE_COURIER);
    expect(PRIVATE_COURIER.form.map(({ key, kind, group, required }) => [key, kind, group, required])).toEqual([
      ['member', 'member', 'config', true],
    ]);
    expect(PRIVATE_COURIER.capabilities).toMatchObject({ usesNetwork: false, manualStatus: true, undispatch: true });
  });

  it('accepts every parcel with the order number as its tracking number, the same on a second try', async () => {
    // Arrange
    const parcels = [parcel('ref-1', '#00000041'), parcel('ref-2', '#00000042')];
    const { signal } = new AbortController();
    const call = { signal, http: NO_HTTP(signal) };

    // Act
    const first = await PRIVATE_COURIER.createParcels(ACCOUNT, parcels, call);
    const second = await PRIVATE_COURIER.createParcels(ACCOUNT, parcels, call);

    // Assert
    expect(first).toEqual(
      parcels.map(({ reference, orderNumber }) => ({
        kind: 'accepted',
        reference,
        trackingNumber: orderNumber,
        carrierParcelId: null,
        awaitingValidation: false,
      })),
    );
    expect(second).toEqual(first);
  });
});

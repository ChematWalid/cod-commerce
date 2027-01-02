import { toBusinessId } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import type { CarrierAdapterRegistry } from '../../application/adapter-registry';
import type { CarrierAccountRepository } from '../../infrastructure/carrier-account.repository';
import { CarrierShipments } from '../../infrastructure/carrier-shipments';
import { FakeCarrier } from '../fixtures/fake-carrier';

const SCOPE = { businessId: toBusinessId('9') };
const ACCOUNT = {
  name: 'Main',
  system: 'any',
  status: 'active',
  deletedAt: null,
  silentSince: null,
  unansweredAt: null,
};

const shipmentOver = (adapter: FakeCarrier | undefined, account: object = {}) =>
  new CarrierShipments(
    { ofParcel: () => Promise.resolve({ ...ACCOUNT, ...account }) } as unknown as CarrierAccountRepository,
    { find: () => adapter } as unknown as CarrierAdapterRegistry,
  ).of(SCOPE, '8');

const reading = Object.assign(new FakeCarrier(), {
  readsAsPartlyAccepted: (rawStatus: string) => rawStatus === 'Partiel',
});

describe("a carrier's word that the buyer kept only part", () => {
  it.each([{}, { deletedAt: new Date() }, { status: 'auth_failed' }])(
    'is read by the adapter of the parcel, whatever became of its account: %o',
    async (account) => {
      const shipment = await shipmentOver(reading, account);

      expect(['Partiel', 'Livrée'].map((word) => shipment?.readsAsPartlyAccepted(word))).toEqual([true, false]);
    },
  );

  it.each([
    ['declares no such word', new FakeCarrier()],
    ['has no adapter', undefined],
  ])('is never read for a carrier that %s', async (_case, adapter) => {
    const shipment = await shipmentOver(adapter);

    expect(shipment?.readsAsPartlyAccepted('Partiel')).toBe(false);
  });
});

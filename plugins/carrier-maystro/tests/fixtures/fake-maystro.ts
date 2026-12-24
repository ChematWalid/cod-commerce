import type { CarrierProductOwner, CarrierProducts, RequestPace } from '@cod/plugin-carriers';
import type { CarrierAccountView, ParcelInput, ParcelRef } from '@cod/shared';
import { clientWith, paceOf, recordingSignals } from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { PLACES } from '../../../carriers/tests/fixtures/adapter-kit/places';
import { SYSTEMS } from '../../domain/systems';
import { maystroAdapterOf, type MaystroKit } from '../../infrastructure/maystro.providers';
import { ORDER, siteWithPlaces, STORE, TOKEN } from './maystro-site';

export { paceOf, type Reply } from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
export { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
export * from './maystro-site';

export const PARCEL: ParcelRef = { reference: '9001', trackingNumber: '000217543', carrierParcelId: ORDER };

export const accountOf = (over: Partial<CarrierAccountView> = {}): CarrierAccountView => ({
  accountId: '7',
  system: 'maystro',
  autoValidate: false,
  credentials: { apiToken: TOKEN },
  config: { storeId: STORE },
  ...over,
});

/** {@link CarrierProducts} in memory: one store, `3`, served. */
export function productsInMemory() {
  const ids = new Map<string, string>();
  const keyOf = ({ accountId }: CarrierProductOwner, variantId: string) => `${accountId}:${variantId}`;
  const products: CarrierProducts = {
    idsOf: (owner, variantIds) =>
      Promise.resolve(
        owner.storeId === '3'
          ? new Map(
              variantIds.flatMap((id) => {
                const known = ids.get(keyOf(owner, id));
                return known === undefined ? [] : [[id, known] as const];
              }),
            )
          : null,
      ),
    save: (owner, variantId, id) => {
      const key = keyOf(owner, variantId);
      if (!ids.has(key)) ids.set(key, id);
      return Promise.resolve(ids.get(key) ?? null);
    },
  };
  return { ids, products };
}

interface WorldOptions {
  readonly isOpen?: boolean;
  readonly pace?: RequestPace;
  readonly random?: () => number;
}

/** The adapter as the plugin builds it, over the fake site and a clock the test moves. */
export function world({ isOpen = true, pace = paceOf(), random = () => 0 }: WorldOptions = {}) {
  const site = siteWithPlaces();
  const signals = recordingSignals();
  const clock = { ms: 0 };
  const { ids, products } = productsInMemory();
  const kit: MaystroKit = {
    places: PLACES,
    gate: { isOpen: () => Promise.resolve(isOpen) },
    signals,
    products,
    api: (options) => clientWith({ ...options, signals, pace, now: () => clock.ms }).api,
  };
  const settings = SYSTEMS['maystro'];
  if (settings === undefined) throw new Error('no maystro in the systems data');
  const adapter = maystroAdapterOf('maystro', settings, kit, { now: () => clock.ms, random });
  const createFor = (account: CarrierAccountView, ...parcels: ParcelInput[]) =>
    adapter.createParcels(account, parcels.length === 0 ? [parcelOf()] : parcels, site.call);
  const create = (...parcels: ParcelInput[]) => createFor(accountOf(), ...parcels);
  /** The orders the carrier was asked to make. */
  const orders = () => site.sent('POST').filter((path) => path === '/api/stores/orders/');
  const productsMade = () => site.sent('POST').filter((path) => path === '/api/stores/product/');
  return { site, signals, clock, ids, adapter, create, createFor, orders, productsMade };
}

export const yes = {
  kind: 'accepted',
  reference: '9001',
  trackingNumber: '000217543',
  carrierParcelId: ORDER,
  awaitingValidation: false,
};
export const no = (detail: string | null, reason = 'carrierRejected') => ({
  kind: 'rejected',
  reference: '9001',
  reason,
  detail,
});

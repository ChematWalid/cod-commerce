import type { ParcelInput } from '@cod/shared';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { SYSTEMS } from '../../domain/systems';
import { zrAdapterOf } from '../../infrastructure/zr.providers';
import { accountOf, apiWith, FakeCarrierSite, guid, listed, paceOf, type Reply, SYSTEM } from './fake-zr';
import { PLACES, withPlaces } from './places';

export const CREATE = 'POST /v1/parcels/bulk';
export const EXCHANGE = 'POST /v1/parcels/exchange';
export const FIND = 'POST /v1/parcels/search';
export const ID = guid(1);
export const AT = `/v1/parcels/${ID}`;
export const PARCEL = { reference: '9001', trackingNumber: 'zr-1', carrierParcelId: ID };

export const row = (over: object = {}) => ({
  id: ID,
  trackingNumber: 'zr-1',
  externalId: '9001',
  state: { name: 'commande_recue' },
  ...over,
});
export const made = (over: object = {}) => ({
  index: 0,
  parcelId: ID,
  trackingNumber: 'zr-1',
  externalId: '9001',
  ...over,
});
export const failed = (errorCode: string, externalId = '9001') => ({
  index: 0,
  errorCode,
  errorMessage: 'Synthetic Buyer +213555000001',
  externalId,
});
export const bulk = (successes: readonly unknown[], failures: readonly unknown[] = [], status = 200): Reply => ({
  status,
  json: { successes, failures },
});
export const DUPLICATE = 'ParcelErrors.DuplicateExternalId';

export const yes = {
  kind: 'accepted',
  reference: '9001',
  trackingNumber: 'zr-1',
  carrierParcelId: ID,
  awaitingValidation: true,
};
export const no = (detail: string | null, reason = 'carrierRejected') => ({
  kind: 'rejected',
  reference: '9001',
  reason,
  detail,
});

const SETTINGS = SYSTEMS[SYSTEM];
if (SETTINGS === undefined) throw new Error('the systems data has no ZR Express');
const settings = { ...SETTINGS, baseUrl: 'https://api.example.dz/v1' };

/** The adapter as the plugin builds it, on a fake carrier that has no parcel yet. */
export function world({ isOpen = true, pace = paceOf() } = {}) {
  const carrier = withPlaces(new FakeCarrierSite()).on(FIND, listed([]));
  const { signals } = apiWith();
  const kit = {
    places: PLACES,
    signals,
    gate: { isOpen: () => Promise.resolve(isOpen) },
    api: (options: Parameters<typeof apiWith>[0]) => apiWith({ ...options, pace, signals }).api,
  };
  const adapter = zrAdapterOf(SYSTEM, settings, kit);
  const create = (...parcels: ParcelInput[]) =>
    adapter.createParcels(accountOf(), parcels.length === 0 ? [parcelOf()] : parcels, carrier.call);
  return { carrier, signals, adapter, create };
}

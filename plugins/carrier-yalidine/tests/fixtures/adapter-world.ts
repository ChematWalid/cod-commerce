import type { ParcelInput } from '@cod/shared';
import { Destinations } from '../../infrastructure/destinations';
import { PriceReader } from '../../infrastructure/price-reader';
import { YalidineAdapter } from '../../infrastructure/yalidine.adapter';
import { accountOf, apiWith, FakeYalidine, listed, paceOf, type Reply, SYSTEM } from './fake-yalidine';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { PLACES, withPlaces } from './places';

export const CREATE = 'POST /v1/parcels/';
export const FIND = 'GET /v1/parcels/';
export const PARCEL = { reference: '9001', trackingNumber: 'yal-1', carrierParcelId: null };
export const AT = '/v1/parcels/yal-1';

/** When the adapter believes it asks. */
export const ASKED_AT = '2026-12-24T10:00:00.000Z';

export const row = (over: object = {}) => ({
  order_id: '9001',
  tracking: 'yal-1',
  last_status: 'En préparation',
  ...over,
});
export const answers = (entries: Record<string, unknown>): Reply => ({ json: entries });
export const made = { success: true, order_id: '9001', tracking: 'yal-1', message: '' };
export const refusal = { success: false, order_id: '9001', message: 'Téléphone 0555000001 invalide' };
export const yes = {
  kind: 'accepted',
  reference: '9001',
  trackingNumber: 'yal-1',
  carrierParcelId: null,
  awaitingValidation: false,
};
export const no = (detail: string | null, reason = 'carrierRejected') => ({
  kind: 'rejected',
  reference: '9001',
  reason,
  detail,
});

export function world({ isOpen = true, pace = paceOf() } = {}) {
  const carrier = withPlaces(new FakeYalidine()).on(FIND, listed([]));
  const { api, signals } = apiWith({ pace });
  const destinations = new Destinations({ system: SYSTEM, api, places: PLACES, signals });
  const prices = new PriceReader({ system: SYSTEM, api, destinations, places: PLACES, signals, now: () => 0 });
  const gate = { isOpen: () => Promise.resolve(isOpen) };
  const limits = { maxCollect: 150_000, utcOffset: '+01:00', labelHosts: ['yalidine.app'] };
  const adapter = new YalidineAdapter({
    system: SYSTEM,
    api,
    destinations,
    prices,
    gate,
    ...limits,
    now: () => Date.parse(ASKED_AT),
  });
  const create = (...parcels: ParcelInput[]) =>
    adapter.createParcels(accountOf(), parcels.length === 0 ? [parcelOf()] : parcels, carrier.call);
  return { carrier, signals, adapter, create };
}

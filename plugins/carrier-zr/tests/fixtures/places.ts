import type { Territory } from '../../domain/answers';
import { type FakeCarrierSite, guid, listed } from './fake-zr';

export { PLACES, PROVINCES } from '../../../carriers/tests/fixtures/adapter-kit/places';

const everywhere = { hasHomeDelivery: true, hasPickupPoint: true };

export const wilaya = (code: number, name: string): Territory => ({
  id: guid(code),
  code,
  name,
  level: 'wilaya',
  parentId: null,
  delivery: everywhere,
});
export const commune = (id: number, wilayaCode: number, name: string, over: Partial<Territory> = {}): Territory => ({
  id: guid(id),
  code: id,
  name,
  level: 'commune',
  parentId: guid(wilayaCode),
  delivery: everywhere,
  ...over,
});
export const hub = (id: number, communeId: number | null, isPickupPoint = true) => ({
  id: guid(id),
  isPickupPoint,
  address: { districtTerritoryId: communeId === null ? null : guid(communeId) },
});

export const TERRITORIES = [
  wilaya(6, 'Bejaia'),
  wilaya(16, 'Alger'),
  wilaya(28, 'MSila'),
  commune(601, 6, 'Bejaia'),
  commune(640, 6, 'Ait-Rzine'),
  commune(1601, 16, 'Alger-Centre'),
  commune(1630, 16, 'Bab Ezzouar'),
  commune(2801, 28, 'M sila'),
  commune(2820, 28, 'Bou Saada'),
];
export const HUBS = [hub(9002, 1630), hub(9001, 1630), hub(9000, 1630, false), hub(9003, null)];

export const RECEIVED_ID = guid(701);
export const READY_ID = guid(702);
export const WORKFLOWS = [
  {
    isDefault: true,
    states: [
      { id: RECEIVED_ID, name: 'commande_recue' },
      { id: READY_ID, name: 'pret_a_expedier' },
    ],
  },
];

export const SEARCH_TERRITORIES = 'POST /v1/territories/search';
export const SEARCH_HUBS = 'POST /v1/hubs/search';
export const SEARCH_WORKFLOWS = 'POST /v1/workflows/search';

/** The carrier's lists of places, desks and states. */
export const withPlaces = (carrier: FakeCarrierSite): FakeCarrierSite =>
  carrier
    .on(SEARCH_TERRITORIES, listed(TERRITORIES))
    .on(SEARCH_HUBS, listed(HUBS))
    .on(SEARCH_WORKFLOWS, listed(WORKFLOWS));

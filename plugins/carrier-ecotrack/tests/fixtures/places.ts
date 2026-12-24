import type { FakeCarrierSite } from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';

export const WILAYAS_ROUTE = 'GET /api/v1/get/wilayas';
export const COMMUNES_ROUTE = 'GET /api/v1/get/communes';

export const wilaya = (wilaya_id: number, wilaya_name: string) => ({ wilaya_id, wilaya_name });
export const commune = (wilaya_id: number, nom: string, over: object = {}) => ({
  nom,
  wilaya_id,
  code_postal: '16024',
  has_stop_desk: 1,
  is_active: 1,
  ...over,
});

export const WILAYAS = [wilaya(6, 'Bejaia'), wilaya(16, 'Alger'), wilaya(28, 'Msila')];
export const COMMUNES = [
  commune(6, 'Bejaia'),
  commune(16, 'Alger-Centre'),
  commune(16, 'BAB-EZZOUAR'),
  commune(28, 'Bou Saada'),
];

/** The carrier's two lists, the communes filtered by the wilaya of the query. */
export const withPlaces = (site: FakeCarrierSite): FakeCarrierSite =>
  site.on(WILAYAS_ROUTE, { json: WILAYAS }).on(COMMUNES_ROUTE, ({ url }) => ({
    json: COMMUNES.filter((row) => String(row.wilaya_id) === url.searchParams.get('wilaya_id')),
  }));

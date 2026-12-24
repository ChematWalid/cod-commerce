import type { AdapterSignals } from '@cod/plugin-carriers';
import type { CarrierAccountView, ParcelInput } from '@cod/shared';
import {
  clientWith,
  FakeCarrierSite,
  paceOf,
  recordingSignals,
  type Reply,
} from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { PLACES } from '../../../carriers/tests/fixtures/adapter-kit/places';
import { elogistiaAdapterOf } from '../../infrastructure/elogistia.providers';

/** Synthetic: written by hand from API-SOURCE.md, never recorded. */
export const KEY = 'synthetic-key';
export const CREATE = 'POST /insertCommande/';
export const CANCEL = 'GET /updateOrdersStatus/';
export const ORDER = 'GET /getOrders/';
export const TRACK = 'GET /getManyTracking/';
export const LABEL = 'GET /printBordereau_10x15/';
export const COMMUNES = 'GET /getMunicipalities/';
export const FEES = 'GET /getShippingCost/';
export const DESKS = 'GET /getAgences/';

export const refOf = (trackingNumber: string) => ({ reference: '9001', trackingNumber, carrierParcelId: null });
export const listed = (body: readonly unknown[]): Reply => ({ json: { body, itemCount: body.length } });
export const commune = (name: string, wilaya: string) => ({ Id: '1', name, wilaya });

export const account: CarrierAccountView = {
  accountId: '7',
  system: 'elogistia',
  autoValidate: false,
  credentials: { apiKey: KEY },
  config: {},
};

const fee = (wilayaID: string, home: string, stopdesk: string) => ({ wilayaLabel: 'x', wilayaID, home, stopdesk });
const communes = [commune('Alger Centre', '16'), commune('BAB-EZZOUAR', '16'), commune('Bou Saada', '28')];

export function world({ isOpen = true, pace = paceOf() } = {}) {
  const site = new FakeCarrierSite()
    .on(FEES, listed([fee('16', '400', '250'), fee('28', '700', '0')]))
    .on(COMMUNES, ({ url }) => listed(communes.filter(({ wilaya }) => wilaya === url.searchParams.get('wilaya'))))
    .on(DESKS, listed([{ 'Nom du bureau': 'x', 'Code wilaya': '16', Commune: 'Bab Ezzouar', Adresse: 'x' }]))
    .on(CREATE, { json: { success: 'L-214DMUF', 'Frais de livraison': 0 } });
  const signals = recordingSignals();
  /** Every report as it came, for what must never be in one. */
  const reports: unknown[] = [];
  const reporting: AdapterSignals = {
    problem: (seen) => {
      reports.push(seen);
      signals.problem(seen);
    },
  };
  const adapter = elogistiaAdapterOf({
    api: (options) => clientWith({ ...options, pace, signals: reporting }).api,
    places: PLACES,
    signals: reporting,
    gate: { isOpen: () => Promise.resolve(isOpen) },
  });
  const create = (...parcels: ParcelInput[]) =>
    adapter.createParcels(account, parcels.length === 0 ? [parcelOf()] : parcels, site.call);
  return { site, signals, reports, pace, adapter, create };
}

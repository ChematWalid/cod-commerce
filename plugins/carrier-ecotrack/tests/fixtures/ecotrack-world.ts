import type { AdapterSignals, CarrierAdapterKit, RequestPace } from '@cod/plugin-carriers';
import {
  type CarrierAccountView,
  type ParcelInput,
  type ParcelOutcome,
  type ParcelRef,
  SNOWFLAKE_EPOCH_MS,
} from '@cod/shared';
import {
  clientWith,
  FakeCarrierSite,
  paceOf,
  recordingSignals,
  type Reply,
} from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
import { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';
import { PLACES } from '../../../carriers/tests/fixtures/adapter-kit/places';
import type { EcotrackSystem } from '../../domain/systems';
import { ecotrackAdapterOf } from '../../infrastructure/ecotrack.providers';
import { withPlaces } from './places';

export { type Asked, paceOf, type Reply } from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
export { parcelOf } from '../../../carriers/tests/fixtures/adapter-kit/parcels';

export const DAY_MS = 86_400_000;
/** A day and a half after the reference `9001` was made, which as an id of ours is the first of January 2025. */
export const NOW = SNOWFLAKE_EPOCH_MS + 1.5 * DAY_MS;
export const TOKEN = 'synthetic-token';
export const ORIGIN = 'https://carrier.example';
export const OTHER_ORIGIN = 'https://other.example';

export const ROUTES = {
  check: 'GET /api/v1/validate/token',
  create: 'POST /api/v1/create/orders',
  find: 'GET /api/v1/get/orders',
  validate: 'POST /api/v1/valid/order',
  cancel: 'DELETE /api/v1/delete/order',
  statuses: 'GET /api/v1/get/orders/status',
  info: 'GET /api/v1/get/tracking/info',
  label: 'GET /api/v1/get/order/label',
  fees: 'GET /api/v1/get/fees',
} as const;

const GENERIC: EcotrackSystem = {
  origin: null,
  requestRates: [{ capacity: 5, windowSeconds: 8 }],
  utcOffset: '+01:00',
};

export const accountOf = (over: Partial<CarrierAccountView> = {}): CarrierAccountView => ({
  accountId: '7',
  system: 'ecotrack',
  autoValidate: false,
  credentials: { apiToken: TOKEN },
  config: { baseUrl: ORIGIN },
  ...over,
});
export const PARCEL: ParcelRef = { reference: '9001', trackingNumber: 'ECO1', carrierParcelId: null };
/** {@link PARCEL}, made with the account's present login. */
export const OWN_PARCEL: ParcelRef = { ...PARCEL, isSameLogin: true };

export const made = { success: true, tracking: 'ECO1' };
export const resultOf = (entry: unknown): Reply => ({ json: { results: { '9001': entry } } });
export const row = (over: object = {}) => ({ tracking: 'ECO1', reference: '9001', status: 'en_hub', ...over });
export const pageOf = (data: readonly unknown[], over: object = {}): Reply => ({
  json: { current_page: 1, last_page: 1, total: data.length, data, ...over },
});
export const statusesOf = (data: object): Reply => ({ json: { data } });
export const fieldsRefused = (...fields: string[]): Reply => ({
  status: 422,
  json: { message: 'synthetic', errors: Object.fromEntries(fields.map((field) => [field, ['synthetic']])) },
});
/** `count` entries under names nobody asked for. */
export const manyOf = (count: number, value: unknown): Record<string, unknown> =>
  Object.fromEntries(Array.from({ length: count }, (_, index) => [`k${String(index)}`, value]));

export const accepted = (awaitingValidation: boolean): ParcelOutcome => ({
  kind: 'accepted',
  reference: '9001',
  trackingNumber: 'ECO1',
  carrierParcelId: null,
  awaitingValidation,
});
export const rejected = (
  detail: string | null,
  reason: Extract<ParcelOutcome, { kind: 'rejected' }>['reason'] = 'carrierRejected',
): ParcelOutcome => ({ kind: 'rejected', reference: '9001', reason, detail });

interface WorldOptions {
  readonly system?: string;
  readonly settings?: EcotrackSystem;
  readonly isOpen?: boolean;
  readonly now?: number;
  readonly pace?: RequestPace;
}

/** The real adapter and client in front of a fake carrier. */
export function world(options: WorldOptions = {}) {
  const { system = 'ecotrack', settings = GENERIC, isOpen = true, now = NOW, pace = paceOf() } = options;
  const site = withPlaces(new FakeCarrierSite());
  const { seen, problem } = recordingSignals();
  const problems: unknown[] = [];
  const signals: AdapterSignals = {
    problem: (reported) => {
      problems.push(reported);
      problem(reported);
    },
  };
  const kit: Pick<CarrierAdapterKit, 'places' | 'gate' | 'signals' | 'api'> = {
    places: PLACES,
    gate: { isOpen: () => Promise.resolve(isOpen) },
    signals,
    api: (asked) => clientWith({ ...asked, pace, signals, now: () => now }).api,
  };
  const adapter = ecotrackAdapterOf(system, settings, kit, () => now);
  const create = (parcel: ParcelInput = parcelOf(), account = accountOf()) =>
    adapter.createParcels(account, [parcel], site.call);
  /** The requests of one route, as path and query. */
  const sentTo = (route: string): string[] =>
    site.asked
      .filter(({ method, url }) => `${method} ${url.pathname}` === route)
      .map(({ url }) => `${url.pathname}${url.search}`);
  return { site, adapter, create, sentTo, seen, problems };
}
type World = ReturnType<typeof world>;

interface Method {
  readonly name: string;
  /** The request the method is about. */
  readonly route: string;
  readonly run: (world: World, account?: CarrierAccountView) => Promise<unknown>;
}

/** Every method that reaches the carrier. */
export const METHODS: readonly Method[] = [
  {
    name: 'validateCredentials',
    route: ROUTES.check,
    run: ({ adapter, site }, account = accountOf()) => adapter.validateCredentials(account, site.call),
  },
  { name: 'createParcels', route: ROUTES.create, run: ({ create }, account) => create(parcelOf(), account) },
  {
    name: 'findParcel',
    route: ROUTES.find,
    run: ({ adapter, site }, account = accountOf()) => adapter.findParcel(account, '9001', site.call),
  },
  {
    name: 'validate',
    route: ROUTES.validate,
    run: ({ adapter, site }, account = accountOf()) => adapter.validate(account, [OWN_PARCEL], site.call),
  },
  {
    name: 'cancel',
    route: ROUTES.cancel,
    run: ({ adapter, site }, account = accountOf()) => adapter.cancel(account, OWN_PARCEL, site.call),
  },
  {
    name: 'getStatuses',
    route: ROUTES.statuses,
    run: ({ adapter, site }, account = accountOf()) => adapter.getStatuses(account, [OWN_PARCEL], site.call),
  },
  {
    name: 'getLabels',
    route: ROUTES.label,
    run: ({ adapter, site }, account = accountOf()) => adapter.getLabels(account, [OWN_PARCEL], site.call),
  },
  {
    name: 'syncPrices',
    route: ROUTES.fees,
    run: ({ adapter, site }, account = accountOf()) => adapter.syncPrices(account, site.call),
  },
];

/** What a call answered or threw. */
export const settled = (call: Promise<unknown>): Promise<unknown> => call.catch((error: unknown) => error);

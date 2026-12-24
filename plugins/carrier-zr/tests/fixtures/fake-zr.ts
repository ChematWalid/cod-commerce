import type { CarrierApiOptions } from '@cod/plugin-carriers';
import type { CarrierAccountView } from '@cod/shared';
import {
  clientWith,
  type FakeCarrierSite,
  type Reply,
} from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';
import { ZR_LOGIN } from '../../infrastructure/zr.providers';

export {
  type Asked,
  FakeCarrierSite,
  paceOf,
  type Reply,
} from '../../../carriers/tests/fixtures/adapter-kit/fake-carrier-site';

export const SYSTEM = 'zr-express';
export const KEY = 'synthetic-key';

/** A synthetic id of the shape the carrier uses. */
export const guid = (n: number): string => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;

/** The answer of a search that has no more pages. */
export const listed = (items: readonly unknown[], over: object = {}): Reply => ({
  json: { items, totalCount: items.length, hasNext: false, ...over },
});
/** The carrier's "no": problem details, whose words may quote the buyer. */
export const problem = (status: number, title = 'General.Validation'): Reply => ({
  status,
  json: { title, status, detail: 'Synthetic Buyer +213555000001', errors: [] },
});

export const accountOf = (over: Partial<CarrierAccountView> = {}): CarrierAccountView => ({
  accountId: '7',
  system: SYSTEM,
  autoValidate: false,
  credentials: { apiKey: KEY, tenantId: 'synthetic-tenant' },
  config: {},
  ...over,
});

/** The real client signed in at ZR Express, on a clock the test moves. */
export const apiWith = (over: Partial<CarrierApiOptions> = {}) =>
  clientWith({ system: SYSTEM, baseUrl: 'https://api.example.dz/v1', ...ZR_LOGIN, ...over });

/** The bodies sent to a route, in order. */
export const bodiesOf = (carrier: FakeCarrierSite, method: string, path: string): unknown[] =>
  carrier.asked.filter((asked) => asked.method === method && asked.url.pathname === path).map(({ body }) => body);

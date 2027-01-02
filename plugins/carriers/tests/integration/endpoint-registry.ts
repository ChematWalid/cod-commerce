import {
  CARRIER_ACCOUNT_ERROR_CODES,
  CARRIER_ROUTES as R,
  DISPATCH_ROUTES as D,
  ORDER_CARRIER_ERROR_CODES,
  ORDER_CARRIER_ROUTE,
  type PermissionKey,
} from '@cod/shared';
import { FAKE_SYSTEM } from '../fixtures/fake-carrier';

/** One REST route of carriers: the permission its guard asks, and what another business's id answers. */
export interface RouteEntry {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly route: string;
  readonly access: PermissionKey;
  /** The code of the 404 for another business's id; absent when the route names no id. */
  readonly notFound?: string;
  /** A body a writer would send. */
  readonly body?: Readonly<Record<string, unknown>>;
}

/** Synthetic: recognisable if one ever reaches a log or an answer. */
export const TOKEN_ONE = 'synthetic-carrier-token-AAAA-1111';
export const TOKEN_TWO = 'synthetic-carrier-token-BBBB-2222';

/** A connection the fake carrier accepts. */
export const connectBody = (extra: Readonly<Record<string, unknown>> = {}): Readonly<Record<string, unknown>> => ({
  system: FAKE_SYSTEM,
  name: 'Main account',
  autoValidate: false,
  writeOpeningNote: true,
  openingAllowed: true,
  fields: { token: TOKEN_ONE, baseUrl: 'https://api.example.dz' },
  ...extra,
});

const VIEW = 'delivery.carriers.view';
const EDIT = 'delivery.carriers.edit';
const DISPATCH = 'orders.dispatch';
const SETTLE = 'orders.parcels.settle-doubt';
const notFound = CARRIER_ACCOUNT_ERROR_CODES.NOT_FOUND;

/** Every REST route the plugin's controllers declare; the coverage test checks it against the decorators. */
export const ROUTE_REGISTRY: readonly RouteEntry[] = [
  { method: 'GET', route: R.catalogue, access: VIEW },
  { method: 'GET', route: R.accounts, access: VIEW },
  { method: 'POST', route: R.accounts, access: 'delivery.carriers.connect', body: connectBody() },
  { method: 'GET', route: R.account, access: VIEW, notFound },
  { method: 'PATCH', route: R.account, access: EDIT, notFound, body: { name: 'Taken over' } },
  { method: 'DELETE', route: R.account, access: 'delivery.carriers.delete', notFound },
  { method: 'PUT', route: R.refundRates, access: EDIT, notFound, body: { home: 1, desk: 1 } },
  { method: 'POST', route: R.priceSync, access: EDIT, notFound },
  {
    method: 'PATCH',
    route: ORDER_CARRIER_ROUTE,
    access: DISPATCH,
    notFound: ORDER_CARRIER_ERROR_CODES.ORDER_NOT_FOUND,
    body: { agentId: null },
  },
  { method: 'POST', route: D.preflight, access: DISPATCH, body: { ids: ['1'] } },
  { method: 'POST', route: D.dispatch, access: DISPATCH, body: { ids: ['1'] } },
  { method: 'POST', route: D.orders, access: DISPATCH, body: { ids: ['1'] } },
  { method: 'GET', route: D.agents, access: DISPATCH },
  { method: 'GET', route: D.batch, access: DISPATCH, notFound: ORDER_CARRIER_ERROR_CODES.BATCH_NOT_FOUND },
  { method: 'GET', route: D.parcel, access: DISPATCH, notFound: ORDER_CARRIER_ERROR_CODES.ORDER_NOT_FOUND },
  { method: 'GET', route: D.doubts, access: SETTLE, notFound: ORDER_CARRIER_ERROR_CODES.ORDER_NOT_FOUND },
  {
    method: 'POST',
    route: D.settleDoubt,
    access: SETTLE,
    notFound: ORDER_CARRIER_ERROR_CODES.ORDER_NOT_FOUND,
    body: { parcelId: '1', answer: 'neverSent' },
  },
];

export const routeKey = (entry: RouteEntry): string => `${entry.method} ${entry.route}`;

import {
  CARRIER_ACCOUNT_ERROR_CODES as A,
  CARRIER_ROUTES as R,
  DISPATCH_ROUTES as D,
  ORDER_CARRIER_ERROR_CODES as O,
  ORDER_CARRIER_ROUTE,
} from '@cod/shared';

/**
 * Every REST route of the carriers plugin and how one business (or a member of another store) reaches for rows it may
 * not have (P5.S1). `tests/unit/p5-carriers-sweep.test.ts` fails when a declared route has no entry here.
 */

/** The ids one business's calls name. */
export interface CarrierRows {
  readonly accountId: string;
  /** The administrator a Private Courier account is assigned to. */
  readonly memberId: string;
  /** A Confirmed order of the first store that was never dispatched. */
  readonly orderId: string;
  /** An order of the first store that has a parcel. */
  readonly dispatchedOrderId: string;
  readonly batchId: string;
}

/** Ids no row has: what a foreign id must answer exactly like. */
export const UNKNOWN_ROWS: CarrierRows = {
  accountId: '9007199254740881',
  memberId: '999999999',
  orderId: '9007199254740883',
  dispatchedOrderId: '9007199254740885',
  batchId: '9007199254740887',
};

export interface CarrierCall {
  readonly path: string;
  readonly body?: Readonly<Record<string, unknown>>;
  readonly headers?: Readonly<Record<string, string>>;
}

/** What a refused call answers: a status and code, or a 2xx that lists the named order as `notFound` or leaves it out. */
export type Refusal =
  | { readonly status: number; readonly code: string }
  | { readonly status: number; readonly listedNotFound: true }
  | { readonly status: number; readonly leftOut: true }
  /** An answer whose only result failed with this code (tracking's bulk actions). */
  | { readonly status: number; readonly failedCode: string }
  /** A list or count with nothing in it. */
  | { readonly status: number; readonly empty: true };

/** One way to name the other business's rows. */
export interface ForeignProbe<Rows extends Record<keyof Rows, string> = CarrierRows> {
  readonly label: string;
  readonly call: (own: Rows, theirs: Rows) => CarrierCall;
  readonly refusal: Refusal;
}

export interface SweptCarrierRoute<Rows extends Record<keyof Rows, string> = CarrierRows> {
  readonly method: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  readonly route: string;
  /** The route called with `rows`. */
  readonly call: (rows: Rows) => CarrierCall;
  /** Empty for a list: it names no id, and must hold none of the other business's values. */
  readonly foreign: readonly ForeignProbe<Rows>[];
  /**
   * What a member holding every carriers and dispatch permission on the second store only gets, naming the business's
   * first-store rows; null where the answer is theirs to read (accounts are business-wide, D5105).
   */
  readonly secondStoreMember: Refusal | null;
  /** What a first-store member who sees assigned orders only gets for rows not assigned to them. */
  readonly assignedOnly?: Refusal;
  /** What the business's plain member gets, where its own permissions pass the route's guard; 403 otherwise. */
  readonly member?: Refusal;
}

const at = (route: string, id: string): string => route.replace(/:\w+/, id);
const FORBIDDEN_STATUS = 403;
const EVERY_STORE: Refusal = { status: FORBIDDEN_STATUS, code: 'FORBIDDEN' };
const NO_ACCOUNT: Refusal = { status: 404, code: A.NOT_FOUND };
const NO_ORDER: Refusal = { status: 404, code: O.ORDER_NOT_FOUND };
const NEVER_SENT = { parcelId: '9007199254740889', answer: 'neverSent' } as const;
const LEFT_OUT: Refusal = { status: 200, leftOut: true };

export const connectBody = (memberId: string, name = 'Sweep courier'): Readonly<Record<string, unknown>> => ({
  system: 'private-courier',
  name,
  autoValidate: false,
  writeOpeningNote: false,
  openingAllowed: true,
  fields: { member: memberId },
});

/** A route that names an account in its path. */
const byAccount = (
  method: SweptCarrierRoute['method'],
  route: string,
  body: CarrierCall['body'],
  secondStoreMember: Refusal | null,
): SweptCarrierRoute => ({
  method,
  route,
  call: (rows) => ({ path: at(route, rows.accountId), ...(body === undefined ? {} : { body }) }),
  foreign: [
    {
      label: 'their account',
      call: (_own, theirs) => ({ path: at(route, theirs.accountId), ...(body === undefined ? {} : { body }) }),
      refusal: NO_ACCOUNT,
    },
  ],
  secondStoreMember,
});

const list = (route: string): SweptCarrierRoute => ({
  method: 'GET',
  route,
  call: () => ({ path: route }),
  foreign: [],
  secondStoreMember: null,
});

/** `POST /orders/dispatch` and its preflight, which name orders and an account in the body. */
const dispatching = (route: string, status: number): SweptCarrierRoute => ({
  method: 'POST',
  route,
  call: (rows) => ({ path: route, body: { ids: [rows.orderId], agentId: rows.accountId } }),
  foreign: [
    {
      label: 'their order, own account',
      call: (own, theirs) => ({ path: route, body: { ids: [theirs.orderId], agentId: own.accountId } }),
      refusal: { status, listedNotFound: true },
    },
    {
      label: 'their order, no account named',
      call: (_own, theirs) => ({ path: route, body: { ids: [theirs.orderId] } }),
      refusal: { status, listedNotFound: true },
    },
    {
      label: 'own order, their account',
      call: (own, theirs) => ({ path: route, body: { ids: [own.orderId], agentId: theirs.accountId } }),
      refusal: NO_ACCOUNT,
    },
  ],
  secondStoreMember: { status, listedNotFound: true },
});

export const CARRIER_SWEEP: readonly SweptCarrierRoute[] = [
  list(R.catalogue),
  list(R.accounts),
  {
    method: 'POST',
    route: R.accounts,
    call: (rows) => ({ path: R.accounts, body: connectBody(rows.memberId) }),
    foreign: [
      {
        label: 'their member as courier',
        call: (_own, theirs) => ({ path: R.accounts, body: connectBody(theirs.memberId) }),
        refusal: { status: 422, code: A.ASSIGNEE_NOT_ELIGIBLE },
      },
    ],
    secondStoreMember: EVERY_STORE,
  },
  byAccount('GET', R.account, undefined, null),
  byAccount('PATCH', R.account, { name: 'Taken over' }, EVERY_STORE),
  byAccount('DELETE', R.account, undefined, EVERY_STORE),
  byAccount('PUT', R.refundRates, { home: 1, desk: 1 }, EVERY_STORE),
  byAccount('POST', R.priceSync, undefined, EVERY_STORE),
  {
    method: 'PATCH',
    route: ORDER_CARRIER_ROUTE,
    call: (rows) => ({ path: at(ORDER_CARRIER_ROUTE, rows.orderId), body: { agentId: null } }),
    foreign: [
      {
        label: 'their order',
        call: (own, theirs) => ({ path: at(ORDER_CARRIER_ROUTE, theirs.orderId), body: { agentId: own.accountId } }),
        refusal: NO_ORDER,
      },
      {
        label: 'own order, their account',
        call: (own, theirs) => ({ path: at(ORDER_CARRIER_ROUTE, own.orderId), body: { agentId: theirs.accountId } }),
        refusal: NO_ACCOUNT,
      },
    ],
    secondStoreMember: NO_ORDER,
  },
  dispatching(D.preflight, 200),
  dispatching(D.dispatch, 202),
  {
    method: 'POST',
    route: D.orders,
    call: (rows) => ({ path: D.orders, body: { ids: [rows.orderId] } }),
    foreign: [
      {
        label: 'their order',
        call: (_own, theirs) => ({ path: D.orders, body: { ids: [theirs.orderId] } }),
        refusal: LEFT_OUT,
      },
    ],
    secondStoreMember: LEFT_OUT,
  },
  list(D.agents),
  {
    method: 'GET',
    route: D.batch,
    call: (rows) => ({ path: at(D.batch, rows.batchId) }),
    foreign: [
      {
        label: 'their batch',
        call: (_own, theirs) => ({ path: at(D.batch, theirs.batchId) }),
        refusal: { status: 404, code: O.BATCH_NOT_FOUND },
      },
    ],
    secondStoreMember: { status: 404, code: O.BATCH_NOT_FOUND },
  },
  {
    method: 'GET',
    route: D.parcel,
    call: (rows) => ({ path: at(D.parcel, rows.dispatchedOrderId) }),
    foreign: [
      {
        label: 'their order',
        call: (_own, theirs) => ({ path: at(D.parcel, theirs.dispatchedOrderId) }),
        refusal: NO_ORDER,
      },
    ],
    secondStoreMember: NO_ORDER,
  },
  {
    method: 'GET',
    route: D.doubts,
    call: (rows) => ({ path: at(D.doubts, rows.dispatchedOrderId) }),
    foreign: [
      {
        label: 'their order',
        call: (_own, theirs) => ({ path: at(D.doubts, theirs.dispatchedOrderId) }),
        refusal: NO_ORDER,
      },
    ],
    secondStoreMember: NO_ORDER,
  },
  {
    method: 'POST',
    route: D.settleDoubt,
    call: (rows) => ({ path: at(D.settleDoubt, rows.dispatchedOrderId), body: NEVER_SENT }),
    foreign: [
      {
        label: 'their order',
        call: (_own, theirs) => ({ path: at(D.settleDoubt, theirs.dispatchedOrderId), body: NEVER_SENT }),
        refusal: NO_ORDER,
      },
    ],
    secondStoreMember: NO_ORDER,
  },
];

export const sweptKey = ({ method, route }: { readonly method: string; readonly route: string }): string =>
  `${method} ${route}`;

export const LABELS = ['a', 'b'] as const;
export type Label = (typeof LABELS)[number];
export const theOther = (label: Label): Label => (label === 'a' ? 'b' : 'a');

/** Every route once per business (as A against B and B against A), and every foreign probe of each. */
export function directionsOf<Rows extends Record<keyof Rows, string>>(sweep: readonly SweptCarrierRoute<Rows>[]) {
  const directions = sweep.flatMap((swept) => LABELS.map((label) => ({ swept, label })));
  const named = (entries: typeof directions) =>
    entries.map((entry) => ({ ...entry, name: `${entry.label}: ${sweptKey(entry.swept)}` }));
  const probes = directions.flatMap(({ swept, label }) =>
    swept.foreign.map((probe) => ({ name: `${label}: ${sweptKey(swept)}, ${probe.label}`, label, swept, probe })),
  );
  return { directions, named, probes };
}

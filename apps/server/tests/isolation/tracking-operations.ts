import { DELIVERY_EXPORT_TEMPLATE_IDS, TRACKING_ERROR_CODES as C, TRACKING_ROUTES as R } from '@cod/shared';
import { type CarrierRows, type Refusal, type SweptCarrierRoute, UNKNOWN_ROWS } from './carriers-sweep';

/**
 * Every REST route of the tracking plugin and how one business (or a member of another store, or one who sees assigned
 * orders only) reaches for rows it may not have (P5.S2). `tests/unit/p5-tracking-census.test.ts` fails when a declared
 * route has no entry here.
 */

export interface TrackingRows extends CarrierRows {
  readonly storeId: string;
  /** A custom status of kind `label`. */
  readonly labelStatusId: string;
  /** A finished parcel request the owner asked for. */
  readonly actionBatchId: string;
  /** A finished label PDF the owner asked for. */
  readonly labelJobId: string;
}

export const UNKNOWN_TRACKING_ROWS: TrackingRows = {
  ...UNKNOWN_ROWS,
  storeId: '9007199254740889',
  labelStatusId: '9007199254740891',
  actionBatchId: '9007199254740893',
  labelJobId: '9007199254740895',
};

type Route = SweptCarrierRoute<TrackingRows>;

const at = (route: string, id: string): string => route.replace(/:\w+/, id);
const NOT_FOUND = 404;
const NO_PARCEL: Refusal = { status: NOT_FOUND, code: C.NOT_FOUND };
const NO_BATCH: Refusal = { status: NOT_FOUND, code: C.BATCH_NOT_FOUND };
const FORBIDDEN: Refusal = { status: 403, code: 'FORBIDDEN' };
const EMPTY: Refusal = { status: 200, empty: true };
const NOT_ASKED: Refusal = { status: 202, failedCode: C.NOT_FOUND };

const list = (route: string): Route => ({
  method: 'GET',
  route,
  call: () => ({ path: route }),
  foreign: [],
  secondStoreMember: EMPTY,
  assignedOnly: EMPTY,
});

/** A route that names one dispatched order in its path. */
const byOrder = (method: Route['method'], route: string, body?: Readonly<Record<string, unknown>>): Route => {
  const call = (id: string) => ({ path: at(route, id), ...(body === undefined ? {} : { body }) });
  return {
    method,
    route,
    call: (rows) => call(rows.dispatchedOrderId),
    foreign: [{ label: 'their order', call: (_own, theirs) => call(theirs.dispatchedOrderId), refusal: NO_PARCEL }],
    secondStoreMember: NO_PARCEL,
    assignedOnly: NO_PARCEL,
  };
};

/** A bulk request to a carrier: an order out of reach is a failed result, never a failed request. */
const asking = (route: string): Route => ({
  method: 'POST',
  route,
  call: (rows) => ({ path: route, body: { ids: [rows.dispatchedOrderId] } }),
  foreign: [
    {
      label: 'their order',
      call: (_own, theirs) => ({ path: route, body: { ids: [theirs.dispatchedOrderId] } }),
      refusal: NOT_ASKED,
    },
  ],
  secondStoreMember: NOT_ASKED,
  assignedOnly: NOT_ASKED,
});

const labelling = (ids: string, statusId: string) => ({ path: R.labelStatus, body: { ids: [ids], statusId } });

const exporting = (storeId: string) => ({
  path: R.export,
  body: { storeId, scope: 'all', template: DELIVERY_EXPORT_TEMPLATE_IDS[0], format: 'csv' },
});

const STORE_REFUSED: Refusal = { status: 403, code: 'order-ops.list-store-refused' };

export const TRACKING_SWEEP: readonly Route[] = [
  list(R.list),
  list(R.counts),
  byOrder('GET', R.parcel),
  byOrder('PATCH', R.parcel, { trackingStatus: 'in-transit' }),
  byOrder('POST', R.deliver, {}),
  byOrder('POST', R.return, {}),
  byOrder('POST', R.lost, { reason: 'The carrier cannot find it', lostAt: '2026-01-01' }),
  byOrder('POST', R.correctEnd, { endId: '9007199254740897', to: 'on_the_way' }),
  asking(R.undispatch),
  asking(R.validate),
  asking(R.refresh),
  {
    method: 'GET',
    route: R.actions,
    // The poll asks `orders.view`, which the plain member holds: the batch is its requester's only.
    member: NO_BATCH,
    call: (rows) => ({ path: at(R.actions, rows.actionBatchId) }),
    foreign: [
      {
        label: 'their batch',
        call: (_own, theirs) => ({ path: at(R.actions, theirs.actionBatchId) }),
        refusal: NO_BATCH,
      },
    ],
    secondStoreMember: NO_BATCH,
    assignedOnly: NO_BATCH,
  },
  {
    method: 'PUT',
    route: R.labelStatus,
    call: (rows) => labelling(rows.dispatchedOrderId, rows.labelStatusId),
    foreign: [
      {
        label: 'their order, own label',
        call: (own, theirs) => labelling(theirs.dispatchedOrderId, own.labelStatusId),
        refusal: NO_PARCEL,
      },
      {
        label: 'own order, their label',
        call: (own, theirs) => labelling(own.dispatchedOrderId, theirs.labelStatusId),
        refusal: { status: NOT_FOUND, code: C.LABEL_STATUS_NOT_FOUND },
      },
    ],
    secondStoreMember: NO_PARCEL,
    assignedOnly: NO_PARCEL,
  },
  {
    method: 'POST',
    route: R.labels,
    call: (rows) => ({ path: R.labels, body: { ids: [rows.dispatchedOrderId] } }),
    foreign: [
      {
        label: 'their order',
        call: (_own, theirs) => ({ path: R.labels, body: { ids: [theirs.dispatchedOrderId] } }),
        refusal: NO_PARCEL,
      },
    ],
    secondStoreMember: NO_PARCEL,
    assignedOnly: NO_PARCEL,
  },
  {
    method: 'GET',
    route: R.labelJob,
    call: (rows) => ({ path: at(R.labelJob, rows.labelJobId) }),
    foreign: [
      { label: 'their PDF', call: (_own, theirs) => ({ path: at(R.labelJob, theirs.labelJobId) }), refusal: NO_BATCH },
    ],
    secondStoreMember: NO_BATCH,
    assignedOnly: NO_BATCH,
  },
  {
    method: 'POST',
    route: R.export,
    call: (rows) => exporting(rows.storeId),
    foreign: [{ label: 'their store', call: (_own, theirs) => exporting(theirs.storeId), refusal: STORE_REFUSED }],
    secondStoreMember: STORE_REFUSED,
    // `tracking.view-all` is the route's own permission.
    assignedOnly: FORBIDDEN,
  },
];

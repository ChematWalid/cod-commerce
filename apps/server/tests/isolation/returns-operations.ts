import { IDEMPOTENCY_KEY_HEADER, RETURN_ERROR_CODES as C, RETURN_ROUTES as R } from '@cod/shared';
import { type CarrierRows, type Refusal, type SweptCarrierRoute, UNKNOWN_ROWS } from './carriers-sweep';

/**
 * Every REST route of the returns plugin and how one business (or a member of another store, or one who sees assigned
 * orders only) reaches for rows it may not have (P5.S3). `tests/unit/p5-returns-census.test.ts` fails when a declared
 * route has no entry here.
 */

export interface ReturnsRows extends CarrierRows {
  /** An open return of the delivered order (`dispatchedOrderId`), and the line and variant it was opened for. */
  readonly returnId: string;
  readonly itemId: string;
  readonly variantId: string;
  /** What scanning the delivered order's label reads. */
  readonly trackingNumber: string;
}

export const UNKNOWN_RETURNS_ROWS: ReturnsRows = {
  ...UNKNOWN_ROWS,
  returnId: '9007199254740897',
  itemId: '9007199254740899',
  variantId: '999999991',
  trackingNumber: 'NO-SUCH-NUMBER',
};

type Route = SweptCarrierRoute<ReturnsRows>;
type Call = ReturnType<Route['call']>;

const at = (route: string, id: string): string => route.replace(/:\w+/, id);
const NO_RETURN: Refusal = { status: 404, code: C.NOT_FOUND };
const EMPTY: Refusal = { status: 200, empty: true };
const NOT_PROCESSED: Refusal = { status: 200, failedCode: C.NOT_FOUND };

/** A read that names no row in its path: nothing of the other business, and nothing out of reach. */
const reading = (route: string, call: Route['call']): Route => ({
  method: 'GET',
  route,
  call,
  foreign: [],
  secondStoreMember: EMPTY,
  assignedOnly: EMPTY,
  member: EMPTY,
});

/**
 * The plain member's role is `orders: view`, so it holds `orders.returns.view` but not `orders.view-all`: it reads as
 * an assigned-only member. `plugins/returns/tests/integration/returns-scan.int.test.ts` proves the 403 without the key.
 */

/** A route whose path names a return or an order: `call(rows, id)` with the caller's own rows and either's id. */
const naming = (
  method: Route['method'],
  route: string,
  named: 'returnId' | 'dispatchedOrderId',
  call: (own: ReturnsRows) => Omit<Call, 'path'> = () => ({}),
): Route => {
  const of = (own: ReturnsRows, id: string): Call => ({ path: at(route, id), ...call(own) });
  return {
    method,
    route,
    call: (rows) => of(rows, rows[named]),
    foreign: [{ label: 'their row', call: (own, theirs) => of(own, theirs[named]), refusal: NO_RETURN }],
    secondStoreMember: NO_RETURN,
    assignedOnly: NO_RETURN,
  };
};

const counted = ({ variantId }: ReturnsRows) => ({
  body: { products: [{ variantId, totalQuantity: 1, damageQuantity: 0 }] },
});

const kept = ({ itemId }: ReturnsRows) => [{ itemId, componentId: null, quantity: 1 }];
const chosen = ({ itemId }: ReturnsRows) => [{ itemId, quantity: 1 }];

/** A valid exchange body, so a refusal is about the order and not about the input. */
const exchanging = (rows: ReturnsRows) => ({
  orderClient: {
    name: 'Sweep Buyer',
    phone: '0555020399',
    wilayaCode: '16',
    communeOns: '1601',
    address: '1 Rue Didouche',
    deliveryType: 'home',
  },
  orderItems: [{ variantId: rows.variantId, quantity: 1 }],
  returned: chosen(rows),
});

const EXCHANGE_KEY = '0b9f0c9e-7a2e-4f57-9a57-5f6f2a3b9c11';

export const RETURNS_SWEEP: readonly Route[] = [
  reading(R.list, () => ({ path: R.list })),
  reading(R.counts, () => ({ path: R.counts })),
  {
    method: 'GET',
    route: R.scan,
    call: (rows) => ({ path: `${R.scan}?code=${rows.trackingNumber}` }),
    // A code that names no order in reach is not found, whether it is another's or nobody's.
    foreign: [
      {
        label: 'their label',
        call: (_own, theirs) => ({ path: `${R.scan}?code=${theirs.trackingNumber}` }),
        refusal: NO_RETURN,
      },
    ],
    secondStoreMember: NO_RETURN,
    assignedOnly: NO_RETURN,
    member: NO_RETURN,
  },
  { ...naming('GET', R.one, 'returnId'), member: NO_RETURN },
  naming('POST', R.process, 'returnId', counted),
  {
    method: 'POST',
    route: R.bulk,
    call: (rows) => ({ path: R.bulk, body: { ids: [rows.returnId], outcome: 'restock' } }),
    foreign: [
      {
        label: 'their return',
        call: (_own, theirs) => ({ path: R.bulk, body: { ids: [theirs.returnId], outcome: 'restock' } }),
        refusal: NOT_PROCESSED,
      },
    ],
    secondStoreMember: NOT_PROCESSED,
    assignedOnly: NOT_PROCESSED,
  },
  naming('POST', R.cancel, 'returnId', () => ({ body: {} })),
  naming('PUT', R.arrivedFirst, 'returnId', ({ variantId }) => ({ body: { variantId, first: 'paid' } })),
  naming('GET', R.returnable, 'dispatchedOrderId'),
  naming('POST', R.open, 'dispatchedOrderId', (rows) => ({ body: { items: chosen(rows) } })),
  naming('GET', R.exchangePrefill, 'dispatchedOrderId'),
  naming('POST', R.exchangeQuote, 'dispatchedOrderId', (rows) => ({ body: exchanging(rows) })),
  naming('POST', R.exchange, 'dispatchedOrderId', (rows) => ({
    body: { ...exchanging(rows), total: 0, credit: 0 },
    headers: { [IDEMPOTENCY_KEY_HEADER]: EXCHANGE_KEY },
  })),
  naming('POST', R.exchangeReturn, 'dispatchedOrderId', counted),
  naming('GET', R.acceptance, 'dispatchedOrderId'),
  naming('POST', R.acceptanceQuote, 'dispatchedOrderId', (rows) => ({ body: { kept: kept(rows) } })),
  naming('PUT', R.acceptance, 'dispatchedOrderId', (rows) => ({ body: { kept: kept(rows), cash: 100, seen: null } })),
  naming('POST', R.acceptanceUndo, 'dispatchedOrderId', ({ itemId }) => ({ body: { seen: itemId, reason: 'Sweep' } })),
];

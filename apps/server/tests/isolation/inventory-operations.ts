import { randomUUID } from 'node:crypto';
import {
  IDEMPOTENCY_KEY_HEADER,
  IMPORT_CONTENT_TYPE_OF_FORMAT,
  INVENTORY_ERROR_CODES as C,
  INVENTORY_ROUTES as R,
} from '@cod/shared';
import { type CarrierRows, type Refusal, type SweptCarrierRoute, UNKNOWN_ROWS } from './carriers-sweep';

export interface InventoryRows extends CarrierRows {
  readonly itemId: string;
  readonly variantId: string;
  readonly storeId: string;
  readonly sheetId: string;
}

export const UNKNOWN_INVENTORY_ROWS: InventoryRows = {
  ...UNKNOWN_ROWS,
  itemId: '9007199254740901',
  variantId: '999999992',
  storeId: '9007199254740903',
  sheetId: '9007199254740905',
};

type Route = SweptCarrierRoute<InventoryRows>;

const NOT_THEIR_STORE: Refusal = { status: 403, code: C.STORE_STOCK_FORBIDDEN };
const NOTHING: Refusal = { status: 200, empty: true };
const NO_SHEET: Refusal = { status: 404, code: C.SHEET_NOT_FOUND };
const NO_ITEM: Refusal = { status: 404, code: C.ITEM_NOT_FOUND };

export const keyed = () => ({ headers: { [IDEMPOTENCY_KEY_HEADER]: randomUUID() } });

const naming = (method: Route['method'], route: string, body: Readonly<Record<string, unknown>>): Route => {
  const call = ({ itemId }: InventoryRows) => ({ path: route.replace(':id', itemId), body, ...keyed() });
  return {
    method,
    route,
    call,
    foreign: [{ label: 'their item', call: (_own, theirs) => call(theirs), refusal: NO_ITEM }],
    secondStoreMember: NO_ITEM,
  };
};

const ofStore = (route: string, foreign: Route['foreign'] = []): Route => {
  const call = ({ storeId }: InventoryRows) => ({ path: `${route}?storeIds=${storeId}` });
  return {
    method: 'GET',
    route,
    call,
    foreign: [{ label: 'their store', call: (_own, theirs) => call(theirs), refusal: NOT_THEIR_STORE }, ...foreign],
    secondStoreMember: NOT_THEIR_STORE,
  };
};

let callers = 0;
const fromItsOwnAddress = () => {
  callers += 1;
  return { headers: { 'x-forwarded-for': `198.51.100.${String(1 + (callers % 250))}` } };
};

const ofSheet = (route: string, body: Readonly<Record<string, unknown>>): Route => {
  const call = ({ sheetId }: InventoryRows) => ({ path: route.replace(':id', sheetId), body, ...fromItsOwnAddress() });
  return {
    method: 'POST',
    route,
    call,
    foreign: [{ label: 'their sheet', call: (_own, theirs) => call(theirs), refusal: NO_SHEET }],
    secondStoreMember: NO_SHEET,
  };
};

const SHEET_FILE = { format: 'csv', size: 10, contentType: IMPORT_CONTENT_TYPE_OF_FORMAT.csv };

const adding = ({ variantId }: InventoryRows) => ({
  path: R.batch,
  body: { inventories: [{ variantId, quantity: 1 }] },
  ...keyed(),
});

export const INVENTORY_SWEEP: readonly Route[] = [
  ofStore(R.list),
  ofStore(R.summary),
  ofStore(R.history, [
    {
      label: 'their variant',
      call: (_own, { variantId }) => ({ path: `${R.history}?variantId=${variantId}` }),
      refusal: NOTHING,
    },
  ]),
  {
    method: 'GET',
    route: R.export,
    call: () => ({ path: R.export, ...fromItsOwnAddress() }),
    foreign: [],
    secondStoreMember: null,
  },
  {
    method: 'POST',
    route: R.imports,
    call: () => ({ path: R.imports, body: SHEET_FILE, ...fromItsOwnAddress() }),
    foreign: [],
    secondStoreMember: null,
  },
  ofSheet(R.previewImport, {}),
  ofSheet(R.confirmImport, { etag: 'any', seen: {} }),
  {
    method: 'POST',
    route: R.batch,
    call: adding,
    foreign: [{ label: 'their variant', call: (_own, theirs) => adding(theirs), refusal: NO_ITEM }],
    secondStoreMember: NO_ITEM,
  },
  naming('POST', R.add, { quantity: 1 }),
  naming('POST', R.adjust, { delta: 1, reason: 'correction' }),
  naming('PATCH', R.one, { price: 7, lowQuantity: 7 }),
  naming('POST', R.stopCounting, {}),
];

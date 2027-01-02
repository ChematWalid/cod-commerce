import { randomUUID } from 'node:crypto';
import {
  IDEMPOTENCY_KEY_HEADER,
  IMPORT_CONTENT_TYPE_OF_FORMAT,
  INVENTORY_ERROR_CODES as C,
  INVENTORY_ROUTES as R,
  LOCATION_ROUTES as L,
  PACKAGING_ROUTES as P,
} from '@cod/shared';
import { type CarrierRows, type Refusal, type SweptCarrierRoute, UNKNOWN_ROWS } from './carriers-sweep';

export interface InventoryRows extends CarrierRows {
  readonly itemId: string;
  readonly entryId: string;
  readonly entryRecordedAt: string;
  readonly variantId: string;
  readonly productId: string;
  readonly storeId: string;
  readonly locationId: string;
  readonly packagingId: string;
  readonly sheetId: string;
  readonly missingId: string;
  readonly soldVariantId: string;
}

export const UNKNOWN_INVENTORY_ROWS: InventoryRows = {
  ...UNKNOWN_ROWS,
  itemId: '9007199254740901',
  entryId: '9007199254740913',
  entryRecordedAt: '2026-12-31T23:00:00.000Z',
  variantId: '999999992',
  productId: '999999993',
  storeId: '9007199254740903',
  locationId: '9007199254740905',
  packagingId: '9007199254740911',
  sheetId: '9007199254740907',
  missingId: '9007199254740909',
  soldVariantId: '999999993',
};

type Route = SweptCarrierRoute<InventoryRows>;

const NOT_THEIR_STORE: Refusal = { status: 403, code: C.STORE_STOCK_FORBIDDEN };
const NOTHING: Refusal = { status: 200, empty: true };
const NO_SHEET: Refusal = { status: 404, code: C.SHEET_NOT_FOUND };
const NO_ITEM: Refusal = { status: 404, code: C.ITEM_NOT_FOUND };
const NO_ENTRY: Refusal = { status: 404, code: C.ENTRY_NOT_FOUND };
const NO_MISSING_UNITS: Refusal = { status: 404, code: C.MISSING_NOT_FOUND };
const NO_SOLD_GOODS: Refusal = { status: 404, code: C.ORDER_COSTS_NOT_FOUND };
const NO_LOCATION: Refusal = { status: 404, code: C.LOCATION_NOT_FOUND };
const NO_PACKAGING: Refusal = { status: 404, code: C.PACKAGING_NOT_FOUND };
const NO_PACKAGED_PRODUCT: Refusal = { status: 404, code: C.PACKAGING_PRODUCT_NOT_FOUND };
const NOT_A_FIELD: Refusal = { status: 422, code: C.INVALID_INPUT };

export const keyed = () => ({ headers: { [IDEMPOTENCY_KEY_HEADER]: randomUUID() } });

const naming = (method: Route['method'], route: string, body?: Readonly<Record<string, unknown>>): Route => {
  const sent = body === undefined ? {} : { body, ...keyed() };
  const call = ({ itemId }: InventoryRows) => ({ path: route.replace(':id', itemId), ...sent });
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

const correcting = ({ entryId, entryRecordedAt: recordedAt }: InventoryRows) => ({
  path: R.correctEntry.replace(':id', entryId),
  body: { recordedAt, units: 1 },
  ...keyed(),
});

const byLocation = (method: Route['method'], route: string, body: Readonly<Record<string, unknown>> = {}): Route => {
  const call = ({ locationId }: InventoryRows) => ({ path: route.replace(':id', locationId), body });
  return {
    method,
    route,
    call,
    foreign: [{ label: 'their location', call: (_own, theirs) => call(theirs), refusal: NO_LOCATION }],
    secondStoreMember: NO_LOCATION,
  };
};

const firstLocationOf = (storeId: string): string => storeId;

export const NEW_LOCATION = { name: 'Depot', kind: 'shop', wilayaCode: '16', address: null, shipsFromHere: true };

const creatingIn = ({ storeId }: InventoryRows) => ({ path: L.all, body: { ...NEW_LOCATION, storeId }, ...keyed() });

const transferring = ({ variantId, storeId }: InventoryRows, { locationId }: InventoryRows) => ({
  path: L.transfer,
  body: { variantId, fromLocationId: firstLocationOf(storeId), toLocationId: locationId, quantity: 1 },
  ...keyed(),
});
const consolidating = ({ locationId }: InventoryRows) => ({ path: L.consolidate, body: { toLocationId: locationId } });

const settling = ({ missingId }: InventoryRows) => ({
  path: R.settleMissing.replace(':id', missingId),
  body: { from: 'missing', outcome: 'written-off', quantity: 1, seen: 1 },
  ...keyed(),
});

const MISSING_SWEEP: readonly Route[] = [
  ofStore(R.missing),
  {
    method: 'POST',
    route: R.settleMissing,
    call: settling,
    foreign: [{ label: 'their missing units', call: (_own, theirs) => settling(theirs), refusal: NO_MISSING_UNITS }],
    secondStoreMember: NO_MISSING_UNITS,
  },
];

const fillingCosts = ({ soldVariantId: variantId }: InventoryRows) => ({
  path: R.fillOrderCosts,
  body: { variantId, unitCost: 900, seen: 1 },
  ...keyed(),
});

const fillingBoxCosts = ({ packagingId }: InventoryRows) => ({
  path: R.fillOrderCosts,
  body: { packagingId, unitCost: 40, seen: 1 },
  ...keyed(),
});

const ORDER_COSTS_SWEEP: readonly Route[] = [
  ofStore(R.missingOrderCosts),
  {
    method: 'POST',
    route: R.fillOrderCosts,
    call: fillingCosts,
    foreign: [
      { label: 'their sold goods', call: (_own, theirs) => fillingCosts(theirs), refusal: NO_SOLD_GOODS },
      { label: 'their packaging', call: (_own, theirs) => fillingBoxCosts(theirs), refusal: NO_SOLD_GOODS },
    ],
    secondStoreMember: NO_SOLD_GOODS,
  },
];

const TRANSFER_SWEEP: readonly Route[] = [
  {
    method: 'POST',
    route: L.transfer,
    call: (own) => transferring(own, own),
    foreign: [
      { label: 'their variant', call: (own, theirs) => transferring(theirs, own), refusal: NO_ITEM },
      { label: 'their location', call: transferring, refusal: NO_LOCATION },
    ],
    secondStoreMember: NO_ITEM,
  },
  {
    method: 'POST',
    route: L.consolidate,
    call: consolidating,
    foreign: [{ label: 'their location', call: (_own, theirs) => consolidating(theirs), refusal: NO_LOCATION }],
    secondStoreMember: NO_LOCATION,
  },
];

const LOCATION_SWEEP: readonly Route[] = [
  { method: 'GET', route: L.all, call: () => ({ path: L.all }), foreign: [], secondStoreMember: null },
  {
    method: 'POST',
    route: L.all,
    call: creatingIn,
    foreign: [
      {
        label: 'their store named in the body',
        call: (_own, theirs) => creatingIn(theirs),
        refusal: NOT_A_FIELD,
      },
    ],
    secondStoreMember: NOT_A_FIELD,
  },
  byLocation('PATCH', L.one, { name: 'Taken over' }),
  byLocation('POST', L.makeDefault),
  byLocation('POST', L.close),
  byLocation('POST', L.reopen),
];

const ofPackaging = (method: Route['method'], route: string, body: Readonly<Record<string, unknown>>): Route => {
  const call = ({ packagingId }: InventoryRows) => ({ path: route.replace(':id', packagingId), body, ...keyed() });
  return {
    method,
    route,
    call,
    foreign: [{ label: 'their packaging', call: (_own, theirs) => call(theirs), refusal: NO_PACKAGING }],
    secondStoreMember: NO_PACKAGING,
  };
};

export const packagingFor = (productId: string) => ({
  name: 'Small box',
  price: 50,
  quantity: 5,
  productIds: [productId],
});
const packing = ({ productId }: InventoryRows) => ({ path: P.all, body: packagingFor(productId), ...keyed() });

const PACKAGING_SWEEP: readonly Route[] = [
  { method: 'GET', route: P.all, call: () => ({ path: P.all }), foreign: [], secondStoreMember: null },
  {
    method: 'POST',
    route: P.all,
    call: packing,
    foreign: [{ label: 'their product', call: (_own, theirs) => packing(theirs), refusal: NO_PACKAGED_PRODUCT }],
    secondStoreMember: NO_PACKAGED_PRODUCT,
  },
  ofPackaging('PATCH', P.one, { name: 'Taken over' }),
  ofPackaging('POST', P.adjust, { delta: 1, reason: 'correction' }),
];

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
  {
    method: 'POST',
    route: R.correctEntry,
    call: correcting,
    foreign: [{ label: 'their stock entry', call: (_own, theirs) => correcting(theirs), refusal: NO_ENTRY }],
    secondStoreMember: NO_ENTRY,
  },
  naming('POST', R.add, { quantity: 1 }),
  naming('POST', R.adjust, { delta: 1, reason: 'correction' }),
  naming('GET', R.count),
  naming('PATCH', R.one, { price: 7, lowQuantity: 7 }),
  naming('POST', R.stopCounting, {}),
  ...LOCATION_SWEEP,
  ...TRANSFER_SWEEP,
  ...MISSING_SWEEP,
  ...ORDER_COSTS_SWEEP,
  ...PACKAGING_SWEEP,
];

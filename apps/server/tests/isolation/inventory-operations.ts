import { IMPORT_CONTENT_TYPE_OF_FORMAT, INVENTORY_ROUTES as R, LOCATION_ROUTES as L } from '@cod/shared';
import type { InventoryRows } from './inventory-rows';
import {
  keyed,
  NOT_THEIR_STORE,
  NOTHING,
  NO_SHEET,
  NO_ITEM,
  NO_ENTRY,
  NO_MISSING_UNITS,
  NO_SOLD_GOODS,
  NO_LOCATION,
  NOT_A_FIELD,
  type Route,
} from './inventory-sweep';
import { PACKAGING_SWEEP } from './packaging-operations';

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

const movingToOption = ({ optionItemId }: InventoryRows, { otherVariantId }: InventoryRows) => ({
  path: R.moveToOption.replace(':id', optionItemId),
  body: { toVariantId: otherVariantId, quantity: 1 },
  ...keyed(),
});

const OPTION_SWEEP: readonly Route[] = [
  {
    method: 'POST',
    route: R.moveToOption,
    call: (own) => movingToOption(own, own),
    foreign: [
      { label: 'their item', call: (own, theirs) => movingToOption(theirs, own), refusal: NO_ITEM },
      { label: 'their option', call: movingToOption, refusal: NO_ITEM },
    ],
    secondStoreMember: NO_ITEM,
  },
];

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

export const INVENTORY_SWEEP: readonly Route[] = [
  ofStore(R.list, [
    {
      label: 'their product',
      call: (_own, { productId }) => ({ path: `${R.list}?productId=${productId}` }),
      refusal: NOTHING,
    },
  ]),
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
  ...OPTION_SWEEP,
  ...LOCATION_SWEEP,
  ...TRANSFER_SWEEP,
  ...MISSING_SWEEP,
  ...ORDER_COSTS_SWEEP,
  ...PACKAGING_SWEEP,
];

// The synthetic carriers of scripts/evidence/P5.S6.sh: ZR Express and Maystro as the API-SOURCE.md of their plugins
// describes them, written by hand and never recorded from a carrier. NOEST has no answers here: nothing may ask it.
// ZR Express answers by the account's X-Tenant:
//   evidence-ok        everything works
//   evidence-refused   401 to everything
//   evidence-down      503 to everything
// Maystro answers 401 to any other token than `synthetic-maystro-token`.
// `GET /__counts` tells how often each route was asked, with every id written as {id}.
//
//   node P5.S6-carrier-stub.mjs <port> <geo-seed.json> <wilaya-data.json>
/* global process, URL, Buffer */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [port, ...files] = process.argv.slice(2);
const [geo, wilayaNames] = files.map((file) => JSON.parse(readFileSync(file, 'utf8')));
geo.provinces = Object.entries(wilayaNames).map(([code, { fr }]) => ({ code, name: fr }));
const GUID = /[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}/g;
const guid = (n) => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`;
const NOT_FOUND = { status: 404 };
const ZR_NO_PARCEL = { status: 404, json: { title: 'Parcels.NotFound', status: 404 } };
const REFUSED = { status: 400, json: { title: 'General.Validation', status: 400 } };

// --- ZR Express --------------------------------------------------------------------------------------------------------
const EVERYWHERE = { hasHomeDelivery: true, hasPickupPoint: true };
/** Our own places; a wilaya's id is its number's, a commune's its ONS code's. */
const TERRITORIES = [
  ...geo.provinces.map(({ code, name }) => ({
    ...{ id: guid(Number(code)), code: Number(code), name },
    ...{ level: 'wilaya', parentId: null, delivery: EVERYWHERE },
  })),
  ...geo.towns.map(({ codeOns, provinceCode, name, isStopdesk }) => ({
    ...{ id: guid(codeOns), code: codeOns, name, level: 'commune', parentId: guid(Number(provinceCode)) },
    delivery: { ...EVERYWHERE, hasPickupPoint: isStopdesk },
  })),
];
const HUBS = geo.towns
  .filter(({ isStopdesk }) => isStopdesk)
  .map(({ codeOns }) => ({
    ...{ id: guid(100_000 + codeOns), isPickupPoint: true },
    address: { districtTerritoryId: guid(codeOns) },
  }));
const STATES = ['commande_recue', 'pret_a_expedier'].map((name, index) => ({ id: guid(200_001 + index), name }));
/** Alger costs 450, the others 650; 150 less at the desk. */
const RATES = geo.provinces.map(({ code }) => {
  const home = code === '16' ? 450 : 650;
  const deliveryPrices = [
    { deliveryType: 'home', price: home },
    { deliveryType: 'pickup-point', price: home - 150 },
    { deliveryType: 'return', price: 200 },
  ];
  return { toTerritoryId: guid(Number(code)), deliveryPrices };
});
const zrParcels = [];

const pageOf = (rows, { pageNumber = 1, pageSize = 1_000 }) => ({
  json: {
    items: rows.slice((pageNumber - 1) * pageSize, pageNumber * pageSize),
    totalCount: rows.length,
    hasNext: pageNumber * pageSize < rows.length,
  },
});
const stateOf = (id) => STATES.find((state) => state.id === id);

function createdInZr({ externalId, amount, stateId }) {
  const n = zrParcels.length + 1;
  const parcel = {
    ...{ id: guid(300_000 + n), trackingNumber: `ZR-SYN${String(n).padStart(4, '0')}`, externalId, amount },
    ...{ state: { name: stateOf(stateId).name }, isReturn: false, lastStateUpdateAt: new Date().toISOString() },
  };
  zrParcels.push(parcel);
  return { externalId, parcelId: parcel.id, trackingNumber: parcel.trackingNumber };
}

function zrBulk({ parcels }) {
  if (parcels.some(({ stateId }) => stateOf(stateId) === undefined)) return REFUSED;
  return { json: { successes: parcels.map(createdInZr), failures: [] } };
}

const matching = ({ advancedFilter }) =>
  zrParcels.filter((parcel) => advancedFilter.filters.some(({ field, value }) => parcel[field] === value));

/** One parcel by its id or its number. */
function zrParcel(method, key, body) {
  const parcel = zrParcels.find(({ id, trackingNumber }) => id === key || trackingNumber === key);
  if (parcel === undefined) return ZR_NO_PARCEL;
  if (method === 'GET') return { json: parcel };
  if (method === 'DELETE') {
    zrParcels.splice(zrParcels.indexOf(parcel), 1);
    return { status: 204 };
  }
  const state = stateOf(body.newStateId);
  if (state === undefined) return REFUSED;
  Object.assign(parcel, { state: { name: state.name }, lastStateUpdateAt: new Date().toISOString() });
  return { json: {} };
}

const ZR_ROUTES = {
  'POST territories/search': (body) => pageOf(TERRITORIES, body),
  'POST hubs/search': (body) => pageOf(HUBS, body),
  'POST workflows/search': (body) => pageOf([{ isDefault: true, states: STATES }], body),
  'POST parcels/search': (body) => pageOf(matching(body), body),
  'POST parcels/bulk': zrBulk,
  'GET delivery-pricing/rates': () => ({ json: { rates: RATES } }),
};

function zr({ method, path, headers, body }) {
  const tenant = headers['x-tenant'];
  if (tenant === 'evidence-down') return { status: 503 };
  if (tenant !== 'evidence-ok' || headers['x-api-key'] === undefined) return { status: 401 };
  const route = path.replace('api/v1/', '');
  const known = ZR_ROUTES[`${method} ${route}`];
  if (known !== undefined) return known(body);
  const [resource, key] = route.split('/');
  return resource === 'parcels' && key !== undefined ? zrParcel(method, key, body) : NOT_FOUND;
}

// --- Maystro -----------------------------------------------------------------------------------------------------------
const CREATED = 4;
const products = new Map();
const orders = new Map();
const isMaystro = ({ headers }) => headers.authorization === 'Token synthetic-maystro-token';

function madeProduct({ store_id: store, logistical_description }) {
  const id = guid(400_001 + products.size);
  products.set(id, { id, store, logistical_description });
  return { status: 201, json: products.get(id) };
}

function changedStatus(id, { status }) {
  const history = orders.get(id);
  if (history === undefined) return NOT_FOUND;
  const old_status = history.at(-1).status;
  history.push({ status, created_at: new Date().toISOString(), comment: null });
  return { json: { order_id: id, new_status: status, old_status } };
}

const communesOf = (wilaya) =>
  geo.towns
    .filter(({ provinceCode }) => Number(provinceCode) === wilaya)
    .map(({ codeOns: id, name }) => ({ id, wilaya, name, postcode: 0, zone: 1 }));

/** `backend.maystro-delivery.com`: places, products and status changes. */
function maystro(asked) {
  if (!isMaystro(asked)) return { status: 401 };
  const { method, path, query, body } = asked;
  const route = `${method} ${path.replace('api/', '')}`;
  if (route === 'GET shared/wilayas/') return { json: geo.provinces.map(({ code, name }) => [Number(code), name]) };
  if (route === 'GET shared/communes/') return { json: communesOf(Number(query.get('wilaya'))) };
  if (route === 'GET stores/delivery_price/') return { json: { delivery_price: 500 } };
  if (route === 'GET stores/product') return { json: { list: { results: [...products.values()] } } };
  if (route === 'POST stores/product/') return madeProduct(body);
  const [, changed] = /^PATCH shared\/status\/([^/]+)\/$/.exec(route) ?? [];
  return changed === undefined ? NOT_FOUND : changedStatus(changed, body);
}

/** `b.maystro-delivery.com`: orders, which name products made before. */
function maystroOrders(asked) {
  if (!isMaystro(asked)) return { status: 401 };
  const { method, path, body } = asked;
  const route = `${method} ${path.replace('api/', '')}`;
  if (route === 'POST stores/orders/') {
    if (!body.products.every(({ product_id }) => products.has(product_id))) return REFUSED;
    const n = orders.size + 1;
    const id = guid(500_000 + n);
    orders.set(id, [{ status: CREATED, created_at: new Date().toISOString(), comment: null }]);
    return { status: 201, json: { id, display_id: `MAY-SYN${String(n).padStart(4, '0')}`, status: CREATED } };
  }
  const [, read] = /^GET stores\/history_order\/([^/]+)$/.exec(route) ?? [];
  return orders.has(read) ? { json: orders.get(read) } : NOT_FOUND;
}

// --- the server --------------------------------------------------------------------------------------------------------
const SITES = {
  'api.zrexpress.app': zr,
  'backend.maystro-delivery.com': maystro,
  'b.maystro-delivery.com': maystroOrders,
};
const counts = {};

function answer(request, url, text) {
  const [, host, ...rest] = url.pathname.split('/');
  if (host === '__counts') return { json: counts };
  const { method, headers } = request;
  const path = rest.join('/');
  const route = `${method} ${host}/${path.replace(GUID, '{id}')}`;
  counts[route] = (counts[route] ?? 0) + 1;
  const body = text === '' ? {} : JSON.parse(text);
  return SITES[host]?.({ method, path, headers, query: url.searchParams, body }) ?? NOT_FOUND;
}

createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const url = new URL(request.url, 'http://carrier');
  const { status = 200, json } = answer(request, url, String(Buffer.concat(chunks)));
  response.writeHead(status, { 'content-type': 'application/json' });
  response.end(json === undefined ? '' : JSON.stringify(json));
}).listen(Number(port));

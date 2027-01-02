// The synthetic carrier of scripts/evidence/P5.S4.sh: it answers the shapes plugins/carrier-yalidine/API-SOURCE.md
// describes, written by hand and never recorded from a carrier. What it answers depends on the API id only:
//   evidence-ok        everything works
//   evidence-refused   401 to everything
//   evidence-late      the sign-in works, everything else is a 401
//   evidence-down      503 to everything
//   evidence-slow      429 with Retry-After to every fee table
//   evidence-noprices  empty fee tables
//
//   node P5.S4-carrier-stub.mjs <port> <geo-seed.json> <wilaya-data.json>
/* global process, URL, Buffer */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [port, ...files] = process.argv.slice(2);
const [geo, wilayaNames] = files.map((file) => JSON.parse(readFileSync(file, 'utf8')));
geo.provinces = Object.entries(wilayaNames).map(([code, { fr }]) => ({ code, name: fr }));
/** Three wilayas, so a price sync fits in one run. */
const WILAYAS = ['09', '16', '31'];
const townsOf = (id) => geo.towns.filter(({ provinceCode }) => Number(provinceCode) === id);
const wilayaName = (id) => geo.provinces.find(({ code }) => Number(code) === id)?.name ?? '';
const parcels = new Map();

const listed = (data) => ({ json: { has_more: false, total_data: data.length, data, links: {} } });
const rowOf = ({ order_id, tracking, last_status }) => ({
  order_id,
  tracking,
  last_status,
  label: `https://yalidine.app/labels/${tracking}.pdf`,
});

/** Alger costs 400, the others 600; the first commune of a wilaya 50 less, and 150 less at the desk. */
function feesTo(id) {
  const base = id === 16 ? 400 : 600;
  const rows = townsOf(id).map(({ name, isStopdesk }, index) => {
    const home = index === 0 ? base - 50 : base;
    return [String(index), { commune_name: name, express_home: home, express_desk: isStopdesk ? home - 150 : null }];
  });
  return Object.fromEntries(rows);
}

function create(rows) {
  const answer = {};
  for (const row of rows) {
    const tracking = `yal-SYN${String(parcels.size + 1).padStart(4, '0')}`;
    parcels.set(tracking, { order_id: row.order_id, tracking, last_status: 'En préparation' });
    answer[row.order_id] = { success: true, order_id: row.order_id, tracking, message: '' };
  }
  return { json: answer };
}

/** One A6 page that says it is synthetic, with a correct cross-reference table. */
function labelPdf(tracking) {
  const text = `BT /F1 18 Tf 24 360 Td (SYNTHETIC CARRIER LABEL) Tj 0 -40 Td (${tracking}) Tj ET`;
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 298 420] /Contents 4 0 R /Resources << /Font << /F1 5 0 R >> >> >>',
    `<< /Length ${text.length} >>\nstream\n${text}\nendstream`,
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
  ];
  let pdf = '%PDF-1.4\n';
  const offsets = objects.map((object, index) => {
    const at = pdf.length;
    pdf += `${index + 1} 0 obj\n${object}\nendobj\n`;
    return `${String(at).padStart(10, '0')} 00000 n \n`;
  });
  const start = pdf.length;
  const size = objects.length + 1;
  pdf += `xref\n0 ${size}\n0000000000 65535 f \n${offsets.join('')}trailer\n<< /Size ${size} /Root 1 0 R >>\n`;
  return Buffer.from(`${pdf}startxref\n${start}\n%%EOF\n`, 'latin1');
}

function byLogin(id, isCheck, isFees) {
  if (id === 'evidence-down') return { status: 503 };
  if (id === 'evidence-refused' || (id === 'evidence-late' && !isCheck)) return { status: 401 };
  if (id === 'evidence-slow' && isFees) return { status: 429, headers: { 'retry-after': '3600' } };
  if (id === 'evidence-noprices' && isFees) return { json: { per_commune: {} } };
  return null;
}

function parcelRoute(method, tracking, query, body) {
  if (method === 'POST') return create(JSON.parse(body));
  if (tracking === '')
    return listed([...parcels.values()].filter((p) => p.order_id === query.get('order_id')).map(rowOf));
  const parcel = parcels.get(tracking);
  if (method === 'GET') return listed(parcel === undefined ? [] : [rowOf(parcel)]);
  const deleted = parcel?.last_status === 'En préparation';
  if (deleted) parcel.last_status = 'Annulé';
  return { json: [{ tracking, deleted }] };
}

function answer(method, url, headers, body) {
  const [, host, ...rest] = url.pathname.split('/');
  if (host === 'yalidine.app') return { pdf: labelPdf(rest.at(-1).replace('.pdf', '')) };
  const [, resource, tail = ''] = rest;
  const query = url.searchParams;
  const isCheck = resource === 'wilayas' && query.get('page_size') === '1';
  const special = byLogin(headers['x-api-id'], isCheck, resource === 'fees');
  if (special !== null) return special;
  const wilaya = Number(query.get('wilaya_id'));
  if (resource === 'wilayas') {
    return listed(WILAYAS.map((code) => ({ id: Number(code), name: wilayaName(Number(code)), is_deliverable: 1 })));
  }
  if (resource === 'communes') {
    return listed(townsOf(wilaya).map(({ name }) => ({ name, wilaya_id: wilaya, is_deliverable: 1 })));
  }
  if (resource === 'centers') {
    const desks = townsOf(wilaya).filter(({ isStopdesk }) => isStopdesk);
    const wilaya_name = wilayaName(wilaya);
    return listed(desks.map(({ codeOns, name }) => ({ center_id: codeOns, commune_name: name, wilaya_name })));
  }
  if (resource === 'fees') return { json: { per_commune: feesTo(Number(query.get('to_wilaya_id'))) } };
  if (resource === 'parcels') return parcelRoute(method, tail, query, body);
  return { status: 404 };
}

createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const url = new URL(request.url, 'http://carrier');
  const {
    status = 200,
    headers = {},
    json,
    pdf,
  } = answer(request.method, url, request.headers, String(Buffer.concat(chunks)));
  const type = pdf === undefined ? 'application/json' : 'application/pdf';
  response.writeHead(status, { 'content-type': type, ...headers });
  response.end(pdf ?? (json === undefined ? '' : JSON.stringify(json)));
}).listen(Number(port));

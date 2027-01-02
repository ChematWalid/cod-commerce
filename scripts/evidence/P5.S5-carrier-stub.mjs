// The synthetic carrier of scripts/evidence/P5.S5.sh: one Ecotrack platform for every company, answering the shapes
// plugins/carrier-ecotrack/API-SOURCE.md describes, written by hand and never recorded from a carrier. It reads the host
// P5.S4-carrier-http.cjs puts first in the path and ignores it. The token decides: `synthetic-token` works, any other
// is refused.
//
//   node P5.S5-carrier-stub.mjs <port> <geo-seed.json> <wilaya-data.json>
/* global process, URL, Buffer */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [port, ...files] = process.argv.slice(2);
const [geo, wilayaNames] = files.map((file) => JSON.parse(readFileSync(file, 'utf8')));
geo.provinces = Object.entries(wilayaNames).map(([code, { fr }]) => ({ code, name: fr }));
const TOKEN = 'synthetic-token';
/** Three wilayas, so a price sync fits in one run. */
const WILAYAS = [9, 16, 31];
/** Where each buyer's validated parcel is when next asked about, by name; `deleted` is one the carrier has no more. */
const PLANNED = {
  'Nour Belaid': 'en_livraison',
  'Karim Messaoudi': 'en_hub',
  'Lina Haddad': 'vers_wilaya',
  'Yacine Brahimi': 'deleted',
};
const DAY_MS = 86_400_000;
const parcels = new Map();

const townsOf = (id) => geo.towns.filter(({ provinceCode }) => Number(provinceCode) === id);
const wilayaName = (id) => geo.provinces.find(({ code }) => Number(code) === id)?.name ?? '';
const ok = (json) => ({ json });

/** Alger costs 400, the others 600; 150 less at the desk. The carrier writes prices as text. */
const fees = () => ({
  livraison: WILAYAS.map((id) => {
    const home = id === 16 ? 400 : 600;
    return { wilaya_id: id, tarif: String(home), tarif_stopdesk: String(home - 150) };
  }),
});

const communes = (wilaya) =>
  townsOf(wilaya).map(({ name, isStopdesk }) => ({
    nom: name,
    wilaya_id: wilaya,
    code_postal: `${String(wilaya).padStart(2, '0')}000`,
    has_stop_desk: isStopdesk ? 1 : 0,
    is_active: 1,
  }));

function create({ orders }) {
  const results = {};
  for (const { reference, nom_client } of Object.values(orders)) {
    const tracking = `ECO-SYN${String(parcels.size + 1).padStart(4, '0')}`;
    parcels.set(tracking, { reference, status: 'prete_a_expedier', next: PLANNED[nom_client] ?? 'en_hub' });
    results[reference] = { success: true, tracking };
  }
  return ok({ results });
}

const has = (tracking) => parcels.has(tracking) && parcels.get(tracking).status !== 'deleted';

function statusOf({ status }) {
  const date = new Date(Date.now() - DAY_MS).toISOString().slice(0, 10);
  const remark = { reason: 'Synthetic remark', details: 'Sorting centre', driver: 'Synthetic Driver', date };
  return {
    status,
    ...(status === 'en_livraison' ? { driver_phone: '0555000000' } : {}),
    activity: status === 'prete_a_expedier' ? [] : [{ ...remark, time: '09:30:00' }],
  };
}

function validate(tracking) {
  const parcel = parcels.get(tracking);
  if (parcel === undefined) return { status: 422, json: { errors: { tracking: ['unknown'] } } };
  parcel.status = parcel.next;
  return ok({ success: true });
}

/** One A6 page that says it is synthetic, with a correct cross-reference table (as P5.S4's stub makes it). */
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

const ROUTES = {
  'GET validate/token': () => ok({ success: true, message: 'VALID_TOKEN' }),
  'GET get/wilayas': () => ok(WILAYAS.map((id) => ({ wilaya_id: id, wilaya_name: wilayaName(id) }))),
  'GET get/communes': (query) => ok(communes(Number(query.get('wilaya_id')))),
  'GET get/fees': () => ok(fees()),
  'POST create/orders': (query, body) => create(JSON.parse(body)),
  'POST valid/order': (query) => validate(query.get('tracking')),
  'GET get/orders/status': (query) => {
    const asked = query
      .get('trackings')
      .split(',')
      .filter((tracking) => has(tracking));
    return ok({ data: Object.fromEntries(asked.map((tracking) => [tracking, statusOf(parcels.get(tracking))])) });
  },
  // The one question the poller asks about a number that is missing from the list.
  'GET get/tracking/info': (query) =>
    has(query.get('tracking')) ? ok({ activity: [] }) : { status: 422, json: { errors: { tracking: ['unknown'] } } },
  'GET get/order/label': (query) => ({ pdf: labelPdf(query.get('tracking')) }),
};

function answer(method, url, headers, body) {
  if (headers.authorization !== `Bearer ${TOKEN}`) return ok({ success: false, message: 'INVALID_TOKEN' });
  const route = url.pathname.split('/api/v1/')[1];
  return ROUTES[`${method} ${route}`]?.(url.searchParams, body) ?? { status: 404 };
}

createServer(async (request, response) => {
  const chunks = [];
  for await (const chunk of request) chunks.push(chunk);
  const url = new URL(request.url, 'http://carrier');
  const { status = 200, json, pdf } = answer(request.method, url, request.headers, String(Buffer.concat(chunks)));
  response.writeHead(status, { 'content-type': pdf === undefined ? 'application/json' : 'application/pdf' });
  response.end(pdf ?? (json === undefined ? '' : JSON.stringify(json)));
}).listen(Number(port));

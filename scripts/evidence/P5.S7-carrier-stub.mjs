// The synthetic carrier of scripts/evidence/P5.S7.sh: it answers the shapes plugins/carrier-elogistia/API-SOURCE.md
// describes, written by hand and never recorded from a carrier. The key `evidence-refused` gets a 401 to everything.
// A parcel for a buyer whose first name is Nour is delivered as soon as it is asked for; one for Rania is
// kept in part, as the carrier says it; any other has no history yet.
// A create for a buyer whose first name is Mounir gets a 504, which says nothing about the parcel.
//
//   node P5.S7-carrier-stub.mjs <port> <geo-seed.json> <wilaya-data.json>
/* global process, URL, Buffer */
import { readFileSync } from 'node:fs';
import { createServer } from 'node:http';

const [port, ...files] = process.argv.slice(2);
const [geo, wilayaNames] = files.map((file) => JSON.parse(readFileSync(file, 'utf8')));
geo.provinces = Object.entries(wilayaNames).map(([code, { fr }]) => ({ code, name: fr }));
const parcels = new Map();
const STATUSES_OF = {
  Nour: ['Ramassée', 'En transit', 'Livrée'],
  Rania: ['Ramassée', 'En transit', 'Partiel'],
};
const listed = (body) => ({ json: { body, itemCount: body.length } });
const townsOf = (wilaya) => geo.towns.filter(({ provinceCode }) => Number(provinceCode) === Number(wilaya));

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

function create(query) {
  if (query.get('firstname') === 'Mounir') return { status: 504 };
  const tracking = `ELO-SYN${String(parcels.size + 1).padStart(4, '0')}`;
  // Local time, one second apart.
  const at = (second) => new Date(Date.now() + 3_600_000 + second * 1_000).toISOString().slice(0, 19).replace('T', ' ');
  const statuses = STATUSES_OF[query.get('firstname')] ?? [];
  parcels.set(tracking, {
    status: 'À ramasser',
    steps: statuses.map((Statut, index) => ({ Statut, Date: at(index) })),
  });
  return { json: { success: tracking, 'Frais de livraison': 0 } };
}

function histories(query) {
  const known = (query.get('tracking') ?? '').split(',').flatMap((tracking) => {
    const steps = parcels.get(tracking)?.steps ?? [];
    return steps.length === 0 ? [] : [{ tracking, count: steps.length, historique: steps }];
  });
  return known.length === 0 ? { status: 404, json: 'Commande not found or no log yet.' } : { json: known };
}

function cancel(tracking) {
  const parcel = parcels.get(tracking);
  if (parcel === undefined) return { status: 404 };
  parcel.status = 'Annulée';
  return { json: { success: true, tracking, new_statue: { label: parcel.status } } };
}

const wilayas = () => geo.provinces.map(({ code }) => Number(code)).filter((code) => code <= 58);
const ROUTES = {
  insertCommande: create,
  getManyTracking: histories,
  updateOrdersStatus: (query) => cancel(query.get('tracking')),
  getOrders: (query) =>
    listed([{ Tracking: query.get('tracking'), Status: parcels.get(query.get('tracking'))?.status ?? '' }]),
  printBordereau_10x15: (query) => ({ pdf: labelPdf(query.get('tracking')) }),
  getMunicipalities: (query) =>
    listed(
      townsOf(query.get('wilaya')).map(({ codeOns, name }) => ({ Id: codeOns, name, wilaya: query.get('wilaya') })),
    ),
  getShippingCost: () =>
    listed(wilayas().map((id) => ({ wilayaID: String(id), home: id === 16 ? '400' : '700', stopdesk: '250' }))),
  getAgences: () =>
    listed(
      geo.towns
        .filter(({ isStopdesk }) => isStopdesk)
        .map(({ provinceCode, name }) => ({ 'Code wilaya': String(Number(provinceCode)), Commune: name })),
    ),
};

createServer((request, response) => {
  request.resume();
  const { pathname, searchParams } = new URL(request.url, 'http://carrier');
  const [, , endpoint] = pathname.split('/');
  const key = searchParams.get('key') ?? searchParams.get('apiKey');
  const refused = { status: 401, json: { Message: "Votre apiKey n'est pas valide" } };
  const answered = key === 'evidence-refused' ? refused : (ROUTES[endpoint]?.(searchParams) ?? { status: 404 });
  const { status = 200, json, pdf } = answered;
  response.writeHead(status, { 'content-type': pdf === undefined ? 'application/json' : 'application/pdf' });
  response.end(pdf ?? (json === undefined ? '' : JSON.stringify(json)));
}).listen(Number(port));

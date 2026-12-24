// Browser part of scripts/evidence/P5.S7.sh.
//
//   node P5.S7-screens.mjs <dashboard-url> <out-dir> <facts.json> <language-viewport>
//
// The demo owner: the catalogue, the four connect forms, the connected accounts and the parcel the poll job delivered.
/* global console, process */
import { mkdirSync, readFileSync } from 'node:fs';
import { byTestId, chromium, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';

const [target, outDir, factsFile, tag] = process.argv.slice(2);
if (!target || !outDir || !factsFile || !tag) throw new Error('usage: see the header of this file');
mkdirSync(outDir, { recursive: true });
const base = target.replace(/\/$/, '');
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const T = poCatalogue(lang, ['carriers']);
const FORMS = [
  ['elogistia', 'Elogistia'],
  ['ecom', 'Ecom Delivery'],
  ['zimou', 'Zimou Express'],
  ['osen', 'Osen Express'],
];

const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const shot = (page, name) => shoot(page, `${name}-${tag}`, lang, { outDir });

async function connectShots(page) {
  for (const [key, name] of FORMS) {
    await open(page, '/delivery');
    await byTestId(page, 'carriers-add').click();
    const catalogue = byTestId(page, 'carriers-catalogue');
    await catalogue.waitFor();
    if (key === 'elogistia') await shot(page, 'dash-carriers-catalogue');
    await catalogue.getByRole('button', { name: new RegExp(`^${name}`) }).click();
    await byTestId(page, 'carriers-account-form').waitFor();
    await shot(page, `dash-carriers-${key}-form`);
  }
}

async function accountShot(page) {
  await open(page, '/delivery');
  const account = visible(byTestId(page, 'carriers-account').filter({ hasText: 'Elogistia Alger' }));
  await account.waitFor();
  await account.getByText(T('carriers.prices-synced').split('{')[0].trim()).first().waitFor();
  await shot(page, 'dash-carriers-accounts');
}

async function deliveredShot(page) {
  // The first tab lists only the parcels still on their way.
  await open(page, '/tracking?view=all');
  await visible(byTestId(page, 'tracking-row').filter({ hasText: 'ELO-SYN0001' })).waitFor();
  await shot(page, 'dash-tracking-delivered');
}

const browser = await chromium.launch();
const owner = { base, lang, vp, email: 'owner@demo.example.test', channelToken: facts.channelToken };
const { page } = await signedIn(browser, owner);
let failed = false;
for (const step of [connectShots, accountShot, deliveredShot]) {
  try {
    await step(page);
  } catch (error) {
    // One part that fails leaves the others their shots; the run fails at the end.
    failed = true;
    console.error(`EVIDENCE FINDING: ${tag} ${step.name}: ${error.message.split('\n').slice(0, 4).join(' ')}`);
  }
}
await browser.close();
if (failed) process.exit(1);

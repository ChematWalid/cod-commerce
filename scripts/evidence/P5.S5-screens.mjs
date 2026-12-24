// Browser part of scripts/evidence/P5.S5.sh.
//
//   node P5.S5-screens.mjs <dashboard-url> <out-dir> <facts.json> <language-viewport>
//
// The demo owner: the catalogue with the Ecotrack family, the connect form of the generic system and of a company, a
// refused address, the accounts, the tracking page after the statuses were read, and a parcel gone at the carrier. Each PNG goes to stdout as
// `shot <name>`.
/* global console, process */
import { mkdirSync, readFileSync } from 'node:fs';
import { byTestId, chromium, poCatalogue, proved, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';

const [target, outDir, factsFile, tag] = process.argv.slice(2);
if (!target || !outDir || !factsFile || !tag) throw new Error('usage: see the header of this file');
mkdirSync(outDir, { recursive: true });
const base = target.replace(/\/$/, '');
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const T = poCatalogue(lang, ['carriers', 'tracking']);
const OWNER = 'owner@demo.example.test';

const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const shot = (page, name, options = {}) => shoot(page, `${name}-${tag}`, lang, { outDir, ...options });
const system = (page, name) => byTestId(page, 'carriers-catalogue').getByRole('button', { name, exact: true });

async function openCatalogue(page) {
  await open(page, '/delivery');
  await byTestId(page, 'carriers-add').click();
  await byTestId(page, 'carriers-catalogue').waitFor();
}

async function catalogueShot(page) {
  await openCatalogue(page);
  for (const name of [
    'Ecotrack',
    'DHD Express',
    'Anderson',
    'TSL Express',
    'Navex Delivery',
    '48HR Express',
    'Packers',
  ])
    await system(page, name).waitFor();
  await byTestId(page, 'carriers-catalogue').getByRole('button').filter({ hasText: '48HR 2 Express' }).waitFor();
  await system(page, 'Ecotrack').evaluate((element) => {
    element.scrollIntoView({ block: 'center' });
  });
  await shot(page, 'dash-carriers-catalogue');
}

async function openForm(page, name) {
  await openCatalogue(page);
  await system(page, name).click();
  const form = byTestId(page, 'carriers-account-form');
  await form.waitFor();
  return form;
}

async function formShots(page) {
  await openForm(page, 'DHD Express');
  await shot(page, 'dash-carriers-form-brand');
  const form = await openForm(page, 'Ecotrack');
  await shot(page, 'dash-carriers-form-generic');
  // The adapter's two fields, in the form's order: the address, then the token.
  await form.locator('input[type="url"]').fill('https://192.168.1.10');
  await form.locator('input[type="password"]').fill('synthetic-token');
  await form.getByRole('button', { name: T('carriers.connect'), exact: true }).click();
  await form.getByText(T('carriers.field-url'), { exact: true }).waitFor();
  await shot(page, 'dash-carriers-address-refused');
  proved('a private address is refused on its field');
}

async function accountsShot(page) {
  await open(page, '/delivery');
  for (const name of ['Ecotrack Oran', 'DHD Alger'])
    await visible(byTestId(page, 'carriers-account').filter({ hasText: name })).waitFor();
  await shot(page, 'dash-carriers-accounts');
}

async function trackingShot(page) {
  await open(page, '/tracking');
  await byTestId(page, 'tracking-page').waitFor();
  for (const number of facts.orders)
    await visible(byTestId(page, 'tracking-row').filter({ hasText: String(number) })).waitFor();
  await shot(page, 'dash-tracking');
}

async function goneShot(page) {
  const row = visible(byTestId(page, 'tracking-row').filter({ hasText: String(facts.gone) }));
  await row.getByText(T('tracking.gone'), { exact: true }).waitFor();
  await row.getByRole('button', { name: String(facts.gone) }).click();
  await byTestId(page, 'tracking-gone').waitFor();
  await shot(page, 'dash-tracking-gone');
}

const browser = await chromium.launch();
let failed = false;
/** One part that fails leaves the others their shots; the run fails at the end. */
async function part(name, work) {
  try {
    await work();
  } catch (error) {
    failed = true;
    console.error(`EVIDENCE FINDING: ${tag} ${name}: ${error.message.split('\n').slice(0, 4).join(' ')}`);
  }
}
const { page } = await signedIn(browser, { base, lang, vp, email: OWNER, channelToken: facts.channelToken });
await part('catalogue', () => catalogueShot(page));
await part('forms', () => formShots(page));
await part('accounts', () => accountsShot(page));
await part('tracking', () => trackingShot(page));
await part('gone', () => goneShot(page));
await browser.close();
if (failed) process.exit(1);

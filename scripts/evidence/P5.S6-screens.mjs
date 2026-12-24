// Browser part of scripts/evidence/P5.S6.sh.
//
//   node P5.S6-screens.mjs <dashboard-url> <out-dir> <facts.json> <language-viewport>
//
// As the demo owner: the connect forms of ZR Express, Maystro and NOEST (with its notice), the three accounts, and a
// dispatch refused because parcels cannot be sent with NOEST yet. Each PNG goes to stdout as `shot <name>`.
/* global console, process */
import { mkdirSync, readFileSync } from 'node:fs';
import { byTestId, chromium, poCatalogue, proved, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { fail } from './lib/p3-s4-browser.mjs';

const [target, outDir, factsFile, tag] = process.argv.slice(2);
if (!target || !outDir || !factsFile || !tag) throw new Error('usage: see the header of this file');
mkdirSync(outDir, { recursive: true });
const base = target.replace(/\/$/, '');
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const T = poCatalogue(lang, ['carriers']);
const OWNER = 'owner@demo.example.test';
const NOEST_ACCOUNT = 'NOEST Alger';
const ACCOUNTS = ['ZR Alger', 'Maystro Alger', NOEST_ACCOUNT];

const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const shot = (page, name) => shoot(page, `${name}-${tag}`, lang, { outDir });

/** The connect form of the system called `name`; `text` is a message it must show, or null. */
async function formShot(page, { key, name, text }) {
  await open(page, '/delivery');
  await byTestId(page, 'carriers-add').click();
  await byTestId(page, 'carriers-catalogue')
    .getByRole('button', { name: new RegExp(`^${name}`) })
    .click();
  const form = byTestId(page, 'carriers-account-form');
  await form.waitFor();
  if (text !== null) await form.getByText(T(text), { exact: true }).waitFor();
  const isNoticed = (await form.getByText(T('carriers.connect-only-notice'), { exact: true }).count()) > 0;
  if (isNoticed !== (key === 'noest'))
    fail(`${name}: the "cannot be sent yet" notice is ${isNoticed ? '' : 'not '}shown`);
  await shot(page, `dash-carriers-${key}-form`);
}

async function accountsShot(page) {
  await open(page, '/delivery');
  const rows = byTestId(page, 'carriers-account').filter({ visible: true });
  for (const name of ACCOUNTS) await rows.filter({ hasText: name }).waitFor();
  if ((await rows.count()) !== ACCOUNTS.length) fail(`${await rows.count()} accounts, wanted ${ACCOUNTS.length}`);
  const noest = rows.filter({ hasText: NOEST_ACCOUNT });
  await noest.getByText(T('carriers.status-unchecked'), { exact: true }).waitFor();
  await noest.getByText(T('carriers.connect-only-notice'), { exact: true }).waitFor();
  await shot(page, 'dash-carriers-accounts');
  proved('the NOEST account says that it is not checked and that no parcel can be sent with it yet');
}

/** Refused before anything is sent, so the order stays Confirmed for the next language and width. */
async function dispatchShot(page) {
  await open(page, `/cod-orders/${facts.order.id}`);
  await visible(byTestId(page, 'order-ops-detail-dispatch')).click();
  const dialog = byTestId(page, 'carriers-dispatch');
  await dialog.locator('li').filter({ hasText: facts.order.number }).first().getByRole('combobox').click();
  await page.getByRole('option').filter({ hasText: NOEST_ACCOUNT }).click();
  await dialog.getByRole('button', { name: T('carriers.dispatch-submit'), exact: true }).click();
  await dialog.getByText(T('carriers.reason-not-ready'), { exact: true }).waitFor();
  await shot(page, 'dash-dispatch-noest-refused');
  proved('a dispatch with the NOEST account is refused, and says why');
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
await part('ZR Express form', () => formShot(page, { key: 'zr', name: 'ZR Express', text: 'carriers.webhook-later' }));
await part('Maystro form', () => formShot(page, { key: 'maystro', name: 'Maystro Delivery', text: null }));
await part('NOEST form', () => formShot(page, { key: 'noest', name: 'NOEST', text: 'carriers.connect-only-notice' }));
await part('accounts', () => accountsShot(page));
await part('dispatch', () => dispatchShot(page));
await browser.close();
if (failed) process.exit(1);

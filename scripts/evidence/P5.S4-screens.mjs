// Browser part of scripts/evidence/P5.S4.sh.
//
//   node P5.S4-screens.mjs <dashboard-url> <out-dir> <facts.json> <language-viewport>
//
// The staff flags screen, then the demo owner: the Yalidine connect form, the accounts in every state the synthetic
// carrier produces, the row menu, a price update asked for, the webhook address, a refused delete, and the pricing
// option that names the account with its communes. Each PNG goes to stdout as `shot <name>`.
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
const T = poCatalogue(lang, ['carriers', 'delivery-pricing']);
const OWNER = 'owner@demo.example.test';
const ACCOUNT = 'Yalidine Alger';

const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const shot = (page, name, options = {}) => shoot(page, `${name}-${tag}`, lang, { outDir, ...options });
const account = (page) => visible(byTestId(page, 'carriers-account').filter({ hasText: ACCOUNT }));

async function flagsShot(browser) {
  const { page, context } = await signedIn(browser, { base, lang, vp });
  await open(page, '/platform/flags');
  await byTestId(page, 'flag-row-experimental-carriers.enabled').waitFor();
  await shot(page, 'dash-flags');
  await context.close();
}

async function chooseAction(page, id) {
  await account(page)
    .getByRole('button', { name: T('carriers.row-actions').replace('{name}', ACCOUNT), exact: true })
    .click();
  const item = page.getByRole('menuitem', { name: T(id), exact: true });
  await item.waitFor();
  return item;
}

async function accountShots(page) {
  await open(page, '/delivery');
  await account(page).waitFor();
  for (const id of ['status-unchecked', 'prices-rate-limited', 'prices-no-prices', 'prices-auth', 'prices-unused'])
    await visible(page.getByText(T(`carriers.${id}`), { exact: true })).waitFor();
  await shot(page, 'dash-carriers-states');

  const sync = await chooseAction(page, 'carriers.action-sync-prices');
  await shot(page, 'dash-carriers-row-menu', { whole: false });
  await sync.click();
  await page.getByText(T('carriers.toast-sync-asked'), { exact: true }).waitFor();
  await account(page).getByText(T('carriers.prices-pending'), { exact: true }).waitFor();
  await shot(page, 'dash-carriers-prices-asked', { whole: false });
  proved('the row menu asks for a price update, and the row says it is running');

  await (await chooseAction(page, 'carriers.action-edit')).click();
  const form = byTestId(page, 'carriers-account-form');
  const address = await form.getByLabel(T('carriers.webhook-address'), { exact: true }).inputValue();
  if (!/^https?:\/\/[^/]+\/webhooks\/yalidine\/[0-9a-f]{32}$/.test(address)) fail('the webhook address is wrong');
  await shot(page, 'dash-carriers-webhook');
  proved('the edit form shows the account its webhook address');
  await page.keyboard.press('Escape');
  await form.waitFor({ state: 'hidden' });

  await (await chooseAction(page, 'carriers.action-delete')).click();
  const dialog = page.getByRole('alertdialog').or(page.getByRole('dialog')).first();
  await dialog.getByRole('button', { name: T('carriers.action-delete'), exact: true }).click();
  await page.getByText(T('carriers.error-busy'), { exact: true }).waitFor();
  await shot(page, 'dash-carriers-delete-refused', { whole: false });
  proved('deleting an account a pricing option names is refused, and says why');
}

async function connectShot(page) {
  await open(page, '/delivery');
  await byTestId(page, 'carriers-add').click();
  await byTestId(page, 'carriers-catalogue')
    .getByRole('button', { name: /^Yalidine Express/ })
    .click();
  await byTestId(page, 'carriers-account-form').getByText(T('carriers.webhook-later'), { exact: true }).waitFor();
  await shot(page, 'dash-carriers-yalidine-form');
}

async function pricingShots(page) {
  await open(page, '/delivery?tab=pricing');
  await visible(byTestId(page, 'delivery-pricing-row').filter({ hasText: ACCOUNT })).waitFor();
  await shot(page, 'dash-pricing-list');
  await open(page, `/stores/active/delivery/pricing/${facts.group}`);
  const select = page.getByRole('combobox', { name: T('delivery-pricing.field-carrier'), exact: true });
  await select.click();
  await page.getByRole('option').filter({ hasText: ACCOUNT }).waitFor();
  await shot(page, 'dash-pricing-carrier', { whole: false });
  await page.keyboard.press('Escape');
  const alger = page.locator('[data-testid="delivery-pricing-wilaya"][data-province-code="16"]');
  await alger.getByRole('button', { name: T('delivery-pricing.communes'), exact: true }).click();
  await visible(byTestId(page, 'delivery-pricing-commune')).waitFor();
  await alger.evaluate((element) => {
    element.scrollIntoView({ block: 'start' });
  });
  await shot(page, 'dash-pricing-communes', { whole: false });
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
await part('flags', () => flagsShot(browser));
const { page } = await signedIn(browser, { base, lang, vp, email: OWNER, channelToken: facts.channelToken });
await part('connect', () => connectShot(page));
await part('accounts', () => accountShots(page));
await part('pricing', () => pricingShots(page));
await browser.close();
if (failed) process.exit(1);

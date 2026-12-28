/* global console, process, fetch */
import { mkdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { byTestId, chromium, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';

const [target, outDir, factsFile, tag] = process.argv.slice(2);
if (!target || !outDir || !factsFile || !tag)
  throw new Error('usage: P6.S5-screens.mjs <dashboard-url> <out-dir> <facts.json> <ar|en>-<desktop|mobile>');
mkdirSync(outDir, { recursive: true });
const base = target.replace(/\/$/, '');
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');
const T = poCatalogue(lang, ['simulator']);
const UNKNOWN_OUTCOME_WAIT_MS = 45_000;
const STUDY_API = /\/simulations(\?.*)?$/;
const NAME = lang === 'ar' ? 'قميص كتان' : 'Linen shirt';
const VALUES = [
  ['buy-price', '1000'],
  ['sale-price', '3000'],
  ['packaging-cost', '50'],
  ['delivery-difference', '0'],
  ['ad-budget', '20'],
  ['ad-cost', '2'],
  ['usd-rate', '250'],
  ['confirmation-rate', '60'],
  ['delivery-rate', '70'],
  ['fixed-costs', '1000'],
];

const open = (page) => page.goto(`${base}/finance/study`, { waitUntil: 'domcontentloaded' });
const shot = (page, name, options = {}) => shoot(page, `${name}-${tag}`, lang, { outDir, ...options });
const button = (page, id) => visible(page.getByRole('button', { name: T(`simulator.${id}`), exact: true }));
const field = (page, id) => page.getByRole('textbox', { name: T(`simulator.${id}`), exact: true });
const text = (page, id) => visible(page.getByText(T(`simulator.${id}`)));
const rows = (page) => byTestId(page, 'simulator-study-row');

async function listStates(page) {
  let release;
  const held = new Promise((resolve) => {
    release = resolve;
  });
  await page.route(STUDY_API, async (route) => {
    await held;
    await route.abort();
  });
  await open(page);
  await text(page, 'loading').waitFor();
  await page.screenshot({ path: join(outDir, `study-loading-${tag}.png`) });
  release();
  await text(page, 'error-load').waitFor();
  await shot(page, 'study-load-error');
  await page.unroute(STUDY_API);
  await open(page);
  await text(page, 'empty').waitFor();
  await shot(page, 'study-empty');
}

async function editorStates(page) {
  await button(page, 'new').click();
  await text(page, 'results-incomplete').waitFor();
  await shot(page, 'study-new');
  await button(page, 'save').click();
  await text(page, 'error-required').waitFor();
  await shot(page, 'study-field-errors');
  await field(page, 'name').fill(NAME);
  for (const [id, value] of VALUES) await field(page, `field-${id}`).fill(value);
  await text(page, 'result-profit-day').waitFor();
  await shot(page, 'study-results');
  await field(page, 'field-sale-price').fill('1200');
  await shot(page, 'study-losing');
  await field(page, 'field-sale-price').fill('3000');
}

async function unknownOutcomeThenSaved(page) {
  await page.route(STUDY_API, async (route) => {
    if (route.request().method() === 'POST') await route.fetch();
    else await route.continue();
  });
  await button(page, 'save').click();
  await text(page, 'error-unknown-outcome').waitFor({ timeout: UNKNOWN_OUTCOME_WAIT_MS });
  if ((await field(page, 'name').inputValue()) !== NAME) throw new Error('the typed study was thrown away');
  await shot(page, 'study-unknown-outcome');
  await page.unroute(STUDY_API);
  await button(page, 'save').click();
  await text(page, 'saved').waitFor();
  await button(page, 'back').click();
  await rows(page).first().waitFor();
  await open(page);
  await rows(page).first().waitFor();
  const saved = await rows(page).count();
  if (saved !== 1) throw new Error(`the study was saved ${saved} times`);
}

async function savedStates(page) {
  await button(page, 'duplicate').click();
  await rows(page).nth(1).waitFor();
  await open(page);
  await rows(page).nth(1).waitFor();
  await shot(page, 'study-list');
  await button(page, 'delete').click();
  await page.getByRole('alertdialog').waitFor();
  await shot(page, 'study-delete-dialog');
  await page.keyboard.press('Escape');
}

const removeStudies = (page) =>
  page.evaluate(async (token) => {
    const headers = { 'content-type': 'application/json', 'vendure-token': token };
    const call = (path, method) => fetch(path, { method, credentials: 'include', headers });
    for (const { id } of await (await call('/simulations', 'GET')).json()) await call(`/simulations/${id}`, 'DELETE');
  }, facts.channelToken);

async function memberShot(browser, email, name, ready) {
  const { page, context } = await signedIn(browser, { base, lang, vp, email });
  await open(page);
  await ready(page).waitFor();
  await shot(page, name);
  await context.close();
}

const browser = await chromium.launch();
let failed = false;
const step = async (name, run) => {
  try {
    await run();
  } catch (error) {
    failed = true;
    console.error(`EVIDENCE FINDING: ${tag} ${name}: ${error.message.split('\n').slice(0, 4).join(' ')}`);
  }
};
const owner = { base, lang, vp, email: 'owner@demo.example.test', channelToken: facts.channelToken };
const { page } = await signedIn(browser, owner);
for (const walk of [listStates, editorStates, unknownOutcomeThenSaved, savedStates]) {
  await step(walk.name, () => walk(page));
}
await step('view only', () =>
  memberShot(browser, 'orders@demo.example.test', 'study-view-only', (member) => rows(member).first()),
);
await step('one store', () =>
  memberShot(browser, 'limited@demo.example.test', 'study-one-store', (member) => text(member, 'error-forbidden')),
);
await step('no permission', () =>
  memberShot(browser, 'noview@demo.example.test', 'study-no-permission', (member) =>
    member.locator('[data-testid="shell-forbidden"] *').first(),
  ),
);
await step('cleanup', () => removeStudies(page));
await browser.close();
if (failed) process.exit(1);

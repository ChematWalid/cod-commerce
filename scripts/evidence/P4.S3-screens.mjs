// Browser part of scripts/evidence/P4.S3.sh (CLAUDE.md §3a.14): the order pages of the demo owner's dashboard in Arabic
// (RTL) and English, desktop 1280 and phone 375: the detail with its agent upsell panel (and the panel alone), the
// create form empty and filled, the duplicate form with its banner, and the edit form.
//
//   node P4.S3-screens.mjs <api-port> <out-dir> <order-id>
//
// `<order-id>` is the one-piece pending order the API section left untouched. Every shot is checked: dir and lang of the
// document, no raw message key or snowflake id, no third-party name in the page content, no sideways scroll. Env:
// DEMO_OWNER_PASSWORD (read by the session helper, never printed).
/* global process, console, document, window -- Node globals, and browser globals inside page.evaluate */
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import {
  DUPLICATE_BANNER_TEST_ID,
  ORDER_FORM_ADD_TEST_ID,
  ORDER_FORM_LINES_TEST_ID,
  ORDER_FORM_SUBMIT_TEST_ID,
  ORDER_FORM_TOTAL_TEST_ID,
  PRODUCT_PICKER_TEST_ID,
} from '../../plugins/order-ops/dashboard/order-create/constants.ts';
import { ORDER_UPSELL_TEST_ID } from '../../plugins/order-ops/dashboard/order-detail/constants.ts';
import {
  ORDER_CREATE_TEST_ID,
  ORDER_DETAIL_TEST_ID,
  ORDER_EDIT_TEST_ID,
} from '../../packages/shared/src/order-edit/routes.ts';
import { chromium, MAX_BYTES, VIEWPORTS } from './lib/p3-s4-browser.mjs';

const [apiPort, outDir, orderId] = process.argv.slice(2);
if (!apiPort || !outDir || !/^[0-9]+$/.test(orderId ?? '')) throw new Error('usage: see the header of this file');

const DASHBOARD = `http://127.0.0.1:${apiPort}/dashboard`;
const OWNER = 'owner@demo.example.test';
const DIRS = { ar: 'rtl', en: 'ltr' };
/** The checkout product's SKU (lib/p3-s4-catalog.sh), found by the picker's search; the Arabic store sells it. */
const PRODUCT_SKU = 'EV4B-AR-SHIRT';
const STORE_NAME = 'Demo Store';
const ALGIERS = '16';
const BUYER = { name: 'Karim Buyer', phone: '0555 12 34 56' };
/** The create form's labels, from the dashboard catalogues (order-ops.form-*). */
const LABELS = {
  ar: { name: 'الاسم الكامل', phone: 'الهاتف', wilaya: 'الولاية', commune: 'البلدية' },
  en: { name: 'Full name', phone: 'Phone', wilaya: 'Wilaya', commune: 'Commune' },
};
/** A raw message key shown as text means a missing translation; a snowflake id means a raw id leaked into the page. */
const RAW_KEY = /\border-ops\.[a-z-]+\b/;
const RAW_ID = /\b[1-9][0-9]{15,18}\b/;
const BANNED_NAMES = /tassyir|tassya|vendure|next\.js/i;
const PAGE_TIMEOUT_MS = 60_000;

const fail = (message) => {
  throw new Error(message);
};

/** The page's height with everything below the fold: the dashboard scrolls an inner container, not the document. */
const contentHeightOf = (page) =>
  page.evaluate(() =>
    Math.ceil(
      Math.max(
        ...[...document.querySelectorAll('*')].map((each) => each.getBoundingClientRect().top + each.scrollHeight),
      ) + 16,
    ),
  );

async function settle(page) {
  await page
    .waitForLoadState('networkidle', { timeout: 15_000 })
    .catch(() => console.error('a request stayed open past 15 s'));
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({
    content: '*, *::before, *::after { caret-color: transparent !important; transition: none !important; }',
  });
}

/** What the checks found wrong; the run goes on so one run shows every problem, and fails at the end. */
const problems = [];
const note = (message) => {
  console.error(`PROBLEM ${message}`);
  problems.push(message);
};

/** The checks every shot gets, on the page content (the dashboard's own footer notice is not this plugin's). */
async function checks(page, lang, label) {
  const seen = await page.evaluate(() => ({
    dir: document.documentElement.dir,
    lang: document.documentElement.lang,
    text: (document.querySelector('main') ?? document.body).innerText,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  if (seen.dir !== DIRS[lang] || seen.lang !== lang) note(`${label}: lang=${seen.lang} dir=${seen.dir}`);
  if (RAW_KEY.test(seen.text)) note(`${label}: raw message key '${RAW_KEY.exec(seen.text)[0]}'`);
  const rawId = seen.text.match(new RegExp(`.{0,40}${RAW_ID.source}.{0,20}`));
  if (rawId) note(`${label}: a raw id is on the page: ${JSON.stringify(rawId[0])}`);
  if (BANNED_NAMES.test(seen.text)) note(`${label}: a third-party name is on the page`);
  if (seen.overflow > 1) note(`${label}: the page scrolls sideways by ${seen.overflow}px`);
  if (/Page not found|الصفحة غير موجودة/.test(seen.text)) note(`${label}: page not found`);
}

function checkSize(path) {
  const size = statSync(path).size;
  if (size > MAX_BYTES) note(`${path} is ${size} bytes, over ${MAX_BYTES}`);
  console.log(`shot ${path.split('/').pop()} ${size}`);
}

async function shoot(page, lang, name) {
  await settle(page);
  await checks(page, lang, name);
  const path = join(outDir, `${name}.png`);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: await contentHeightOf(page) });
  await page.screenshot({ path, scale: 'css', animations: 'disabled' });
  await page.setViewportSize(viewport);
  checkSize(path);
}

/** One element on its own, for the panel the page-long shot makes small. */
async function shootElement(page, testId, name) {
  const path = join(outDir, `${name}.png`);
  await page.getByTestId(testId).screenshot({ path, scale: 'css', animations: 'disabled' });
  checkSize(path);
}

/** Opens an order page; its route registers after the shell renders, so the page's own marker is what is waited for. */
async function open(page, route, testId) {
  await page.goto(`${DASHBOARD}${route}`, { waitUntil: 'networkidle' });
  await page.getByTestId(testId).waitFor({ timeout: PAGE_TIMEOUT_MS });
}

/** The server's total has arrived: the figure is a number, not the dash of a form still pricing. */
const totalIsPriced = (page) =>
  page.waitForFunction(
    (id) => /[0-9٠-٩]/.test(document.querySelector(`[data-testid="${id}"]`)?.textContent ?? ''),
    ORDER_FORM_TOTAL_TEST_ID,
    { timeout: PAGE_TIMEOUT_MS },
  );

async function detailShots(page, lang, vp) {
  await open(page, `/cod-orders/${orderId}`, ORDER_DETAIL_TEST_ID);
  await page.getByTestId(ORDER_UPSELL_TEST_ID).waitFor({ timeout: PAGE_TIMEOUT_MS });
  await shoot(page, lang, `detail-${lang}-${vp}`);
  await shootElement(page, ORDER_UPSELL_TEST_ID, `upsell-${lang}-${vp}`);
}

async function fillBuyer(page, lang) {
  const form = page.getByTestId(ORDER_CREATE_TEST_ID);
  const label = LABELS[lang];
  await form.getByLabel(label.name, { exact: true }).fill(BUYER.name);
  await form.getByLabel(label.phone, { exact: true }).fill(BUYER.phone);
  await form.getByLabel(label.wilaya, { exact: true }).selectOption(ALGIERS);
  const commune = form.getByLabel(label.commune, { exact: true });
  await commune.locator('option:not([value=""])').first().waitFor({ state: 'attached', timeout: PAGE_TIMEOUT_MS });
  await commune.selectOption({ index: 1 });
}

async function addProduct(page) {
  await page.getByTestId(ORDER_FORM_ADD_TEST_ID).click();
  const picker = page.getByTestId(PRODUCT_PICKER_TEST_ID);
  await picker.getByRole('searchbox').fill(PRODUCT_SKU);
  await picker.getByRole('checkbox').first().waitFor({ timeout: PAGE_TIMEOUT_MS });
  await picker.getByRole('checkbox').first().click();
  // The footer's "Add selected (1)"; the dialog's own close button comes last in the DOM.
  await picker.getByRole('button', { name: /[(][\s]*[1١][\s]*[)]/ }).click();
  await picker.waitFor({ state: 'hidden' });
  await page.getByTestId(ORDER_FORM_LINES_TEST_ID).waitFor();
}

async function createShots(page, lang, vp) {
  await open(page, '/cod-orders/create', ORDER_CREATE_TEST_ID);
  // The owner reaches two stores; the Arabic one sells the checkout product.
  await page.getByTestId(ORDER_CREATE_TEST_ID).locator('select').first().selectOption({ label: STORE_NAME });
  await page.getByTestId(ORDER_FORM_SUBMIT_TEST_ID).waitFor();
  await shoot(page, lang, `create-empty-${lang}-${vp}`);
  await addProduct(page);
  await fillBuyer(page, lang);
  await totalIsPriced(page);
  await shoot(page, lang, `create-filled-${lang}-${vp}`);
}

async function duplicateShot(page, lang, vp) {
  // The app's own link quotes the id (a string), so the router keeps all 18 digits; a bare number would round.
  await open(page, `/cod-orders/create?duplicate=%22${orderId}%22`, ORDER_CREATE_TEST_ID);
  await page.getByTestId(DUPLICATE_BANNER_TEST_ID).waitFor({ timeout: PAGE_TIMEOUT_MS });
  await totalIsPriced(page);
  await shoot(page, lang, `duplicate-${lang}-${vp}`);
}

async function editShot(page, lang, vp) {
  await open(page, `/cod-orders/${orderId}/edit`, ORDER_EDIT_TEST_ID);
  await page.getByTestId(ORDER_FORM_LINES_TEST_ID).waitFor({ timeout: PAGE_TIMEOUT_MS });
  await totalIsPriced(page);
  await shoot(page, lang, `edit-${lang}-${vp}`);
}

async function screens(browser, vp, lang) {
  const context = await browser.newContext({ ...VIEWPORTS[vp], reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await page.goto(`${DASHBOARD}/login`);
    await loginAsOwner(page, DASHBOARD, OWNER);
    await setDisplayLanguage(page, lang);
    await detailShots(page, lang, vp);
    await createShots(page, lang, vp);
    await duplicateShot(page, lang, vp);
    await editShot(page, lang, vp);
    console.error(
      `${vp} ${lang}: detail with its upsell panel, create (empty, filled), duplicate with its banner, edit`,
    );
  } finally {
    await context.close();
  }
}

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
try {
  for (const vp of Object.keys(VIEWPORTS)) for (const lang of Object.keys(DIRS)) await screens(browser, vp, lang);
} finally {
  await browser.close();
}
if (problems.length > 0) fail(`${problems.length} problems in the shots:\n${problems.join('\n')}`);

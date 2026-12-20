// Browser part of scripts/evidence/P4-phase-end.sh: the order create form's phone hint (#521, Arabic) and the buyer's
// ban standing on orders (#525), desktop 1280 and phone 375, Arabic and English.
//
//   node P4-phase-end-screens.mjs <dashboard-url> <out-dir> <banned-order-id> <clean-order-id> <banned-local-phone>
//
// Shots per language and width: create-form (the phone hint), orders-banned (the orders list narrowed to the banned buyer,
// with its "Banned" chip), order-banned (that buyer's order page with the ban reason), ban-dialog (the clean buyer's order
// page after a click on Ban: the customers block dialog). The text of each key figure is written to stderr for the notes.
/* global process, console, document, window */
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import { BLOCK_DIALOG_TEST_ID } from '../../plugins/customers/dashboard/constants.ts';
import { ORDER_ROW_TEST_ID, ORDERS_LIST_TEST_ID } from '../../plugins/order-ops/dashboard/constants.ts';
import { ORDER_FORM_SUBMIT_TEST_ID } from '../../plugins/order-ops/dashboard/order-create/constants.ts';
import { ORDER_BAN_TEST_ID, ORDER_STANDING_TEST_ID } from '../../plugins/order-ops/dashboard/order-detail/constants.ts';
import { ORDER_CREATE_TEST_ID, ORDER_DETAIL_TEST_ID } from '../../packages/shared/src/order-edit/routes.ts';
import { chromium, MAX_BYTES, VIEWPORTS } from './lib/p3-s4-browser.mjs';

const [target, outDir, bannedOrder, cleanOrder, bannedPhone] = process.argv.slice(2);
if (!target || !outDir || !bannedOrder || !cleanOrder || !bannedPhone)
  throw new Error('usage: see the header of this file');

const DASHBOARD = target.replace(/\/$/, '');
const OWNER = 'owner@demo.example.test';
const DIRS = { ar: 'rtl', en: 'ltr' };
const STORE_NAME = 'Demo Store';
const PAGE_TIMEOUT_MS = 60_000;

const problems = [];
const note = (message) => {
  console.error(`PROBLEM ${message}`);
  problems.push(message);
};

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 15_000 }).catch(() => console.error('a request stayed open'));
  await page.evaluate(() => document.fonts.ready);
}

const heightOf = (page) =>
  page.evaluate(() =>
    Math.ceil(
      Math.max(...[...document.querySelectorAll('*')].map((el) => el.getBoundingClientRect().top + el.scrollHeight)) +
        16,
    ),
  );

async function checks(page, lang, label) {
  const seen = await page.evaluate(() => ({
    dir: document.documentElement.dir,
    text: (document.querySelector('main') ?? document.body).innerText,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  if (seen.dir !== DIRS[lang]) note(`${label}: dir=${seen.dir}`);
  if (/\b(order-ops|customers)\.[a-z-]+\b/.test(seen.text)) note(`${label}: a raw message key is on the page`);
  if (seen.overflow > 1) note(`${label}: sideways scroll by ${seen.overflow}px`);
  if (/Page not found|الصفحة غير موجودة/.test(seen.text)) note(`${label}: page not found`);
}

function recorded(path) {
  const size = statSync(path).size;
  if (size > MAX_BYTES) note(`${path} is ${size} bytes, over ${MAX_BYTES}`);
  console.log(`shot ${path.split('/').pop()} ${size}`);
}

/** The whole page, tall enough for everything below the fold. */
async function shoot(page, lang, name) {
  await settle(page);
  await checks(page, lang, name);
  const path = join(outDir, `${name}.png`);
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: await heightOf(page) });
  await page.screenshot({ path, scale: 'css', animations: 'disabled' });
  await page.setViewportSize(viewport);
  recorded(path);
}

/** The viewport as it is: an open dialog floats over the page. */
async function shootViewport(page, lang, name) {
  await checks(page, lang, name);
  const path = join(outDir, `${name}.png`);
  await page.screenshot({ path, scale: 'css', animations: 'disabled' });
  recorded(path);
}

async function createForm(page, lang, vp) {
  await page.goto(`${DASHBOARD}/cod-orders/create`, { waitUntil: 'networkidle' });
  await page.getByTestId(ORDER_CREATE_TEST_ID).waitFor({ timeout: PAGE_TIMEOUT_MS });
  await page.getByTestId(ORDER_CREATE_TEST_ID).locator('select').first().selectOption({ label: STORE_NAME });
  await page.getByTestId(ORDER_FORM_SUBMIT_TEST_ID).waitFor();
  const hints = await page
    .getByTestId(ORDER_CREATE_TEST_ID)
    .evaluate((form) =>
      [...form.querySelectorAll('p, span, small')].map((e) => e.textContent).filter((t) => /0551|٠٥٥١/.test(t ?? '')),
    );
  console.error(`${vp} ${lang} phone hint text nodes: ${JSON.stringify(hints)}`);
  await shoot(page, lang, `create-form-${lang}-${vp}`);
}

async function bannedList(page, lang, vp) {
  await page.goto(`${DASHBOARD}/cod-orders?tab=all&q=${bannedPhone}`, { waitUntil: 'networkidle' });
  await page.getByTestId(ORDERS_LIST_TEST_ID).waitFor({ timeout: PAGE_TIMEOUT_MS });
  await page.locator(`[data-testid="${ORDER_ROW_TEST_ID}"]:visible`).first().waitFor({ timeout: PAGE_TIMEOUT_MS });
  const row = await page.locator(`[data-testid="${ORDER_ROW_TEST_ID}"]:visible`).first().innerText();
  console.error(`${vp} ${lang} banned buyer's row: ${JSON.stringify(row)}`);
  await shoot(page, lang, `orders-banned-${lang}-${vp}`);
}

async function bannedOrderPage(page, lang, vp) {
  await page.goto(`${DASHBOARD}/cod-orders/${bannedOrder}`, { waitUntil: 'networkidle' });
  await page.getByTestId(ORDER_DETAIL_TEST_ID).waitFor({ timeout: PAGE_TIMEOUT_MS });
  const standing = page.getByTestId(ORDER_STANDING_TEST_ID);
  await standing.waitFor({ timeout: PAGE_TIMEOUT_MS });
  console.error(`${vp} ${lang} standing note: ${JSON.stringify(await standing.innerText())}`);
  await shoot(page, lang, `order-banned-${lang}-${vp}`);
}

async function banDialog(page, lang, vp) {
  await page.goto(`${DASHBOARD}/cod-orders/${cleanOrder}`, { waitUntil: 'networkidle' });
  await page.getByTestId(ORDER_DETAIL_TEST_ID).waitFor({ timeout: PAGE_TIMEOUT_MS });
  const button = page.getByTestId(ORDER_BAN_TEST_ID);
  await button.waitFor({ timeout: PAGE_TIMEOUT_MS });
  await button.click();
  const dialog = page.getByTestId(BLOCK_DIALOG_TEST_ID);
  await dialog
    .waitFor({ timeout: PAGE_TIMEOUT_MS })
    .catch(() => note(`ban-dialog-${lang}-${vp}: the Ban button opened no dialog`));
  if ((await dialog.count()) > 0)
    console.error(`${vp} ${lang} ban dialog text: ${JSON.stringify(await dialog.innerText())}`);
  await shootViewport(page, lang, `ban-dialog-${lang}-${vp}`);
}

async function screens(browser, vp, lang) {
  const context = await browser.newContext({ ...VIEWPORTS[vp], reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await page.goto(`${DASHBOARD}/login`);
    await loginAsOwner(page, DASHBOARD, OWNER);
    await setDisplayLanguage(page, lang);
    for (const step of [createForm, bannedList, bannedOrderPage, banDialog]) {
      await step(page, lang, vp).catch((error) => note(`${step.name}-${lang}-${vp}: ${error.message.split('\n')[0]}`));
    }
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
if (problems.length > 0) throw new Error(`${problems.length} problems:\n${problems.join('\n')}`);

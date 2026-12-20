// Browser part of scripts/evidence/P4.S5b.sh (CLAUDE.md §3a.14): the demo owner's orders list in Arabic (RTL) and English,
// desktop 1280 and phone 375, each run on its own pair of pending duplicates (one buyer phone, the older order first):
// the pair flagged "Duplicate", the newer row's menu with "Merge duplicate", the confirm dialog, the list right after the
// merge (success toast, the kept order unflagged, the cancelled twin) and the kept order's page with the merge in its
// timeline.
//
//   node P4.S5b-screens.mjs <api-port> <out-dir> <pairs-json>
//
// `<pairs-json>` maps "<viewport>-<language>" to `{ phone, keptId }` (P4.S5b-api.sh). Every shot is checked: dir and lang
// of the document, no raw message key or snowflake id, no third-party name in the page content, no sideways scroll; the
// words of the menu, dialog and flag are read from the dashboard's own catalogues. Env: DEMO_OWNER_PASSWORD (read by the
// session helper, never printed).
/* global process, console, document, window -- Node globals, and browser globals inside page.evaluate */
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import {
  MERGE_ORDER_DIALOG_TEST_ID,
  ORDER_ROW_TEST_ID,
  ORDERS_LIST_TEST_ID,
  ROW_CONFIRM_TEST_ID,
  ROW_MENU_TEST_ID,
} from '../../plugins/order-ops/dashboard/constants.ts';
import { ORDER_TIMELINE_TEST_ID } from '../../plugins/order-ops/dashboard/order-detail/constants.ts';
import { ORDER_DETAIL_TEST_ID } from '../../packages/shared/src/order-edit/routes.ts';
import { chromium, MAX_BYTES, root, VIEWPORTS } from './lib/p3-s4-browser.mjs';

const [apiPort, outDir, pairsFile] = process.argv.slice(2);
if (!apiPort || !outDir || !pairsFile) throw new Error('usage: see the header of this file');

const DASHBOARD = `http://127.0.0.1:${apiPort}/dashboard`;
const OWNER = 'owner@demo.example.test';
const DIRS = { ar: 'rtl', en: 'ltr' };
const PAIRS = JSON.parse(readFileSync(pairsFile, 'utf8'));
/** A raw message key shown as text means a missing translation; a snowflake id means a raw id leaked into the page. */
const RAW_KEY = /\border-ops\.[a-z-]+\b/;
const RAW_ID = /\b[1-9][0-9]{15,18}\b/;
const BANNED_NAMES = /tassyir|tassya|vendure|next\.js/i;
const PAGE_TIMEOUT_MS = 60_000;
const TOAST = '[data-sonner-toast]';

const fail = (message) => {
  throw new Error(message);
};

/** One message of the order-ops dashboard catalogue (`.po`), single-line entries only. */
const words = (lang, id) => {
  const po = readFileSync(join(root, `plugins/order-ops/dashboard/i18n/${lang}.po`), 'utf8');
  const found = new RegExp(`^msgid "${id.replaceAll('.', '\\.')}"\\nmsgstr "([^"\\n]+)"`, 'm').exec(po);
  return found ? found[1] : fail(`no single-line message ${id} in ${lang}.po`);
};

/** What the checks found wrong; the run goes on so one run shows every problem, and fails at the end. */
const problems = [];
const note = (message) => {
  console.error(`PROBLEM ${message}`);
  problems.push(message);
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
}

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

/** The whole page, tall enough for everything below the fold. */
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

/** The viewport as it is: an open menu, dialog or toast floats over the page and must not be reflowed by a resize. */
async function shootViewport(page, lang, name) {
  await checks(page, lang, name);
  const path = join(outDir, `${name}.png`);
  await page.screenshot({ path, scale: 'css', animations: 'disabled' });
  checkSize(path);
}

/** The pair's list: the all tab, narrowed to the pair's phone so the shot holds the pair alone. */
async function openList(page, phone) {
  await page.goto(`${DASHBOARD}/cod-orders?tab=all&q=${phone}`, { waitUntil: 'networkidle' });
  await page.getByTestId(ORDERS_LIST_TEST_ID).waitFor({ timeout: PAGE_TIMEOUT_MS });
  await page.locator(`[data-testid="${ORDER_ROW_TEST_ID}"]:visible`).first().waitFor({ timeout: PAGE_TIMEOUT_MS });
}

const rowsOf = (page) => page.locator(`[data-testid="${ORDER_ROW_TEST_ID}"]:visible`);

async function listShots(page, lang, vp, pair) {
  const flag = words(lang, 'order-ops.chip-duplicate');
  await openList(page, pair.phone);
  const rows = rowsOf(page);
  if ((await rows.count()) !== 2) note(`list-flagged-${lang}-${vp}: ${await rows.count()} rows, wanted the pair`);
  for (const [index, row] of (await rows.all()).entries()) {
    if (!(await row.innerText()).includes(flag))
      note(`list-flagged-${lang}-${vp}: row ${index + 1} has no "${flag}" flag`);
  }
  await shoot(page, lang, `list-flagged-${lang}-${vp}`);
}

/** Opens the newer (first) row's menu and its Merge item; returns after the confirm dialog shows. */
async function menuAndDialog(page, lang, vp) {
  const newest = rowsOf(page).first();
  await newest.getByTestId(ROW_MENU_TEST_ID).click();
  const item = page.getByRole('menuitem', { name: words(lang, 'order-ops.row-merge'), exact: true });
  await item.waitFor({ timeout: PAGE_TIMEOUT_MS });
  await shootViewport(page, lang, `menu-${lang}-${vp}`);
  await item.click();
  const dialog = page.getByTestId(MERGE_ORDER_DIALOG_TEST_ID);
  await dialog.waitFor({ timeout: PAGE_TIMEOUT_MS });
  const text = await dialog.innerText();
  if (!text.includes(words(lang, 'order-ops.merge-title'))) note(`dialog-${lang}-${vp}: the title is missing`);
  await shootViewport(page, lang, `dialog-${lang}-${vp}`);
  return dialog;
}

/** Confirms, and shoots at once: the toast lives a few seconds, so the pointer holds it while the list refetches. */
async function mergeShot(page, dialog, lang, vp) {
  await dialog.locator('button[type="submit"]').click();
  const toast = page.locator(TOAST).first();
  await toast.waitFor({ timeout: PAGE_TIMEOUT_MS });
  await toast.hover().catch(() => console.error('the toast could not be hovered'));
  const toastText = await toast.innerText();
  if (/[{}]/.test(toastText) || RAW_KEY.test(toastText)) note(`list-merged-${lang}-${vp}: toast text '${toastText}'`);
  // One order left to confirm (the kept one): the cancelled twin offers nothing.
  await page
    .waitForFunction(
      ([row, confirm]) => {
        const shown = (id) =>
          [...document.querySelectorAll(`[data-testid="${id}"]`)].filter((el) => el.offsetParent !== null);
        return shown(row).length === 2 && shown(confirm).length === 1;
      },
      [ORDER_ROW_TEST_ID, ROW_CONFIRM_TEST_ID],
      { timeout: 10_000 },
    )
    .catch(() => note(`list-merged-${lang}-${vp}: the list did not settle on one open order`));
  const flag = words(lang, 'order-ops.chip-duplicate');
  const left = (await page.getByTestId(ORDERS_LIST_TEST_ID).innerText()).includes(flag);
  if (left) note(`list-merged-${lang}-${vp}: a "${flag}" flag is still on the list`);
  await shootViewport(page, lang, `list-merged-${lang}-${vp}`);
  console.error(`${vp} ${lang}: toast "${toastText.replace(/[⁦⁩]/g, '')}"`);
}

async function keptShot(page, lang, vp, pair) {
  await page.goto(`${DASHBOARD}/cod-orders/${pair.keptId}`, { waitUntil: 'networkidle' });
  await page.getByTestId(ORDER_DETAIL_TEST_ID).waitFor({ timeout: PAGE_TIMEOUT_MS });
  const timeline = page.getByTestId(ORDER_TIMELINE_TEST_ID);
  await timeline.waitFor({ timeout: PAGE_TIMEOUT_MS });
  const merged = words(lang, 'order-ops.event-merged');
  if (!(await timeline.innerText()).includes(merged)) note(`kept-${lang}-${vp}: the timeline has no "${merged}" row`);
  await shoot(page, lang, `kept-${lang}-${vp}`);
}

async function screens(browser, vp, lang) {
  const pair = PAIRS[`${vp}-${lang}`] ?? fail(`no pair for ${vp}-${lang}`);
  const context = await browser.newContext({ ...VIEWPORTS[vp], reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await page.goto(`${DASHBOARD}/login`);
    await loginAsOwner(page, DASHBOARD, OWNER);
    await setDisplayLanguage(page, lang);
    await listShots(page, lang, vp, pair);
    const dialog = await menuAndDialog(page, lang, vp);
    await mergeShot(page, dialog, lang, vp);
    await keptShot(page, lang, vp, pair);
    console.error(`${vp} ${lang}: flagged list, row menu, confirm dialog, merged list with its toast, the kept order`);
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

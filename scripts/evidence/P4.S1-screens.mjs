// Browser part of scripts/evidence/P4.S1.sh (CLAUDE.md §3a.14): Settings → Status customization of the demo owner's
// dashboard, Arabic (RTL) and English, desktop 1280 and phone 375.
//
//   node P4.S1-screens.mjs <api-port> <out-dir> empty|filled
//
// `empty`: a business with no custom statuses and no cancel reasons (the empty state of both sections).
// `filled`: after "Use suggested reasons" and two custom statuses (an order status and a Tracking label), both switches
// on, and the create-status dialog open with a name typed. Every shot is checked: dir and lang of the document, no raw
// message key, no third-party name in the page content, no sideways scroll. Env: DEMO_OWNER_PASSWORD (read by the
// session helper, never printed).
/* global process, console, document, window -- Node globals, and browser globals inside page.evaluate */
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import {
  ADD_STATUS_TEST_ID,
  DIALOG_SAVE_TEST_ID,
  LABEL_STATUSES_TEST_ID,
  REASON_ROW_TEST_ID,
  REQUIRE_REASON_TEST_ID,
  SEED_REASONS_TEST_ID,
  STATUS_DIALOG_TEST_ID,
  STATUS_EMPTY_TEST_ID,
  STATUS_ROW_TEST_ID,
  STATUS_SETTINGS_TEST_ID,
} from '../../plugins/order-ops/dashboard/constants.ts';
import { chromium, MAX_BYTES, VIEWPORTS } from './lib/p3-s4-browser.mjs';

const [apiPort, outDir, mode] = process.argv.slice(2);
if (!apiPort || !outDir || !['empty', 'filled'].includes(mode)) throw new Error('usage: see the header of this file');

const DASHBOARD = `http://127.0.0.1:${apiPort}/dashboard`;
const OWNER = 'owner@demo.example.test';
/** The shell's store-scoped leaf of Settings → Status customization (plugins/merchant-shell tree). */
const PAGE = `${DASHBOARD}/stores/active/settings/statuses`;
const DIRS = { ar: 'rtl', en: 'ltr' };
const NAMES = { ar: 'لم يرد مرتين', en: 'No answer twice' };
/** A raw message key shown as text means a missing translation. */
const RAW_KEY = /\border-ops\.[a-z-]+\b/;
const BANNED_NAMES = /tassyir|tassya|vendure|next\.js/i;
const EXPECTED_STATUSES = 2;
const EXPECTED_REASONS = 8;
const DIALOG_SETTLE_MS = 800;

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

/** The checks every shot gets, on the page content (the dashboard's own footer notice is not this plugin's). */
async function checks(page, lang, label) {
  const seen = await page.evaluate(() => ({
    dir: document.documentElement.dir,
    lang: document.documentElement.lang,
    text: (document.querySelector('main') ?? document.body).innerText,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  if (seen.dir !== DIRS[lang] || seen.lang !== lang) fail(`${label}: lang=${seen.lang} dir=${seen.dir}`);
  if (RAW_KEY.test(seen.text)) fail(`${label}: raw message key '${RAW_KEY.exec(seen.text)[0]}'`);
  if (BANNED_NAMES.test(seen.text)) fail(`${label}: a third-party name is on the page`);
  if (seen.overflow > 1) fail(`${label}: the page scrolls sideways by ${seen.overflow}px`);
  if (/Page not found|الصفحة غير موجودة/.test(seen.text)) fail(`${label}: page not found`);
}

async function shoot(page, lang, name, { whole }) {
  await settle(page);
  await checks(page, lang, name);
  const path = join(outDir, `${name}.png`);
  const viewport = page.viewportSize();
  if (whole) await page.setViewportSize({ width: viewport.width, height: await contentHeightOf(page) });
  await page.screenshot({ path, scale: 'css', animations: 'disabled' });
  if (whole) await page.setViewportSize(viewport);
  const size = statSync(path).size;
  if (size > MAX_BYTES) fail(`${path} is ${size} bytes, over ${MAX_BYTES}`);
  console.log(`shot ${name}.png ${size}`);
}

/** Opens the page; its route registers after the shell renders, so the page's own marker is what is waited for. */
async function openPage(page) {
  await page.goto(PAGE, { waitUntil: 'networkidle' });
  await page.getByTestId(STATUS_SETTINGS_TEST_ID).waitFor({ timeout: 60_000 });
}

async function assertEmpty(page) {
  await page.getByTestId(STATUS_EMPTY_TEST_ID).waitFor();
  await page.getByTestId(SEED_REASONS_TEST_ID).waitFor();
  if ((await page.getByTestId(REASON_ROW_TEST_ID).count()) !== 0) fail('empty: a reason row is shown');
  console.error('empty: the statuses and reasons empty states are shown, with no row');
}

async function assertFilled(page) {
  await page.getByTestId(STATUS_ROW_TEST_ID).first().waitFor();
  const statuses = await page.getByTestId(STATUS_ROW_TEST_ID).count();
  const reasons = await page.getByTestId(REASON_ROW_TEST_ID).count();
  if (statuses !== EXPECTED_STATUSES) fail(`filled: ${statuses} status rows, wanted ${EXPECTED_STATUSES}`);
  if (reasons !== EXPECTED_REASONS) fail(`filled: ${reasons} reason rows, wanted ${EXPECTED_REASONS}`);
  for (const id of [LABEL_STATUSES_TEST_ID, REQUIRE_REASON_TEST_ID]) {
    if (!(await page.getByTestId(id).isChecked())) fail(`filled: switch ${id} is off`);
  }
  console.error('filled: 2 status rows, 8 reason rows (7 suggested and one archived), both switches on');
}

/** The create-status dialog with a name typed, closed again without saving. */
async function dialogShot(page, lang, name) {
  await page.getByTestId(ADD_STATUS_TEST_ID).click();
  const dialog = page.getByTestId(STATUS_DIALOG_TEST_ID);
  await dialog.waitFor();
  await dialog.getByRole('textbox').first().fill(NAMES[lang]);
  await dialog.getByTestId(DIALOG_SAVE_TEST_ID).waitFor();
  // The dialog fades in; a shot taken mid-fade shows the page through it.
  await page.waitForTimeout(DIALOG_SETTLE_MS);
  await shoot(page, lang, name, { whole: false });
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
}

async function screens(browser, vp, lang) {
  const context = await browser.newContext({ ...VIEWPORTS[vp], reducedMotion: 'reduce' });
  const page = await context.newPage();
  try {
    await page.goto(`${DASHBOARD}/login`);
    await loginAsOwner(page, DASHBOARD, OWNER);
    await setDisplayLanguage(page, lang);
    await openPage(page);
    if (mode === 'empty') {
      await assertEmpty(page);
      await shoot(page, lang, `statuses-empty-${lang}-${vp}`, { whole: true });
    } else {
      await assertFilled(page);
      await shoot(page, lang, `statuses-filled-${lang}-${vp}`, { whole: true });
      await dialogShot(page, lang, `statuses-dialog-${lang}-${vp}`);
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

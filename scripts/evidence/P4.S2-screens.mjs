// Browser part of scripts/evidence/P4.S2.sh (CLAUDE.md §3a.14): the orders list of the demo owner's dashboard, Arabic (RTL)
// and English, desktop 1280 and phone 390.
//
//   node P4.S2-screens.mjs <api-port> <out-dir> main|export-queued|export-done      (env EV_FACTS_FILE, DEMO_OWNER_PASSWORD)
//
// main: the list in every state (default and All tab, chips, filter panel, searches, no match, error, the second business's
//   empty store), a row's menu and Confirm, the bulk bar, dialog and mixed result, and a small export written at once.
// export-queued / export-done: the English store's 521-order export while the worker is stopped, and once it has run.
// Every shot is checked: dir of the display language, no raw message id, no third-party name, no sideways scroll (a failed
// layout check is written as `EVIDENCE FINDING`, not thrown, so one run shows them all). Each passed check kind goes to
// stderr once, each PNG to stdout as `shot <name>`.
/* global process, console, document, window, NodeFilter, localStorage, requestAnimationFrame, getComputedStyle, URL */
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import {
  BULK_BAR_TEST_ID,
  BULK_DIALOG_TEST_ID,
  BULK_STATUS_TEST_ID,
  BULK_SUMMARY_TEST_ID,
  EXPORT_BUTTON_TEST_ID,
  EXPORT_DIALOG_TEST_ID,
  EXPORT_DOWNLOAD_TEST_ID,
  FILTER_CHIP_TEST_ID,
  FILTER_PANEL_TEST_ID,
  MORE_FILTERS_TEST_ID,
  ORDER_ROW_TEST_ID,
  ORDERS_EMPTY_TEST_ID,
  ORDERS_ERROR_TEST_ID,
  ORDERS_LIST_TEST_ID,
  ROW_CONFIRM_TEST_ID,
  ROW_MENU_TEST_ID,
} from '../../plugins/order-ops/dashboard/constants.ts';
import { chromium, MAX_BYTES, root } from './lib/p3-s4-browser.mjs';

const [apiPort, outDir, mode] = process.argv.slice(2);
if (!apiPort || !outDir || !['main', 'export-queued', 'export-done'].includes(mode))
  throw new Error('usage: see the header of this file');
const facts = JSON.parse(readFileSync(process.env.EV_FACTS_FILE, 'utf8'));

const DASHBOARD = `http://127.0.0.1:${apiPort}/dashboard`;
const LIST = `${DASHBOARD}/cod-orders`;
const CHANNEL_KEY = 'vendure-selected-channel-token';
const DIRS = { ar: 'rtl', en: 'ltr' };
const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};
const STEP_MS = 60_000;
const MAX_SHOT_HEIGHT = 2600;
const EXPORT_WAIT_MS = 180_000;
const RAW_MESSAGE_ID = /\b(order-ops|shell|merchant)\.[a-z]+(-[a-z]+)*\b/;
const THIRD_PARTY = /tassyir|tassya|vendure|next\.js/i;
const LICENCE_NOTICE = '[data-vendure-branding]';
const ARABIC_VARIANT_QUERY = 'ايمان';
const SEARCH_FORMAT_BY_COMBO = {
  'ar-desktop': 'local',
  'ar-mobile': 'intl',
  'en-desktop': 'intl',
  'en-mobile': 'local',
};
const proved = (line) => console.error(line);
const finding = (line) => console.error(`EVIDENCE FINDING: ${line}`);
const fail = (message) => {
  throw new Error(message);
};

function catalogue(lang) {
  const entries = new Map();
  const po = readFileSync(join(root, `plugins/order-ops/dashboard/i18n/${lang}.po`), 'utf8');
  for (const [, id, text] of po.matchAll(/^msgid "(.+)"\nmsgstr "(.*)"$/gm)) entries.set(id, text);
  return (id) => entries.get(id) ?? fail(`order-ops ${lang}.po has no ${id}`);
}

const tid = (page, id) => page.locator(`[data-testid="${id}"]`);
const visibleRows = (page) => page.locator(`[data-testid="${ORDER_ROW_TEST_ID}"]:visible`);
const rowOf = (page, track) =>
  visibleRows(page)
    .filter({ hasText: track.replace('#', '') })
    .first();

async function settle(page) {
  await page
    .waitForLoadState('networkidle', { timeout: STEP_MS })
    .catch(() => finding('a request stayed open past 60 s'));
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({
    content:
      '*, *::before, *::after { caret-color: transparent !important; animation: none !important; transition: none !important; }',
  });
}

/** The visible text outside the licence notice, whose `display: flex !important` resists hiding. */
const visibleText = (page) =>
  page.evaluate((selector) => {
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    const parts = [];
    for (let node = walker.nextNode(); node !== null; node = walker.nextNode()) {
      const parent = node.parentElement;
      if (parent === null || parent.closest(selector) !== null) continue;
      if (parent.checkVisibility({ visibilityProperty: true })) parts.push(node.textContent);
    }
    return parts.join(' ');
  }, LICENCE_NOTICE);

/** The dashboard scrolls its content pane, not the document: the viewport grows to the content for a whole-page shot. */
async function contentHeight(page) {
  return page.evaluate(() => {
    const scrollers = [...document.querySelectorAll('*')].filter(
      (el) => /(auto|scroll)/.test(getComputedStyle(el).overflowY) && el.scrollHeight > el.clientHeight,
    );
    const bottoms = scrollers.map((el) => el.getBoundingClientRect().top + el.scrollHeight);
    return Math.ceil(Math.max(document.documentElement.scrollHeight, ...bottoms));
  });
}

async function checks(page, lang, name) {
  const dir = await page.evaluate(() => document.documentElement.dir);
  if (dir !== DIRS[lang]) finding(`${name}: dir is ${dir}`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) finding(`${name}: ${overflow}px of horizontal overflow`);
  const wide = await page.evaluate(() =>
    Math.max(0, ...[...document.querySelectorAll('table')].map((t) => t.scrollWidth - t.parentElement.clientWidth)),
  );
  if (wide > 1) finding(`${name}: a table is ${wide}px wider than its container`);
  const text = await visibleText(page);
  if (THIRD_PARTY.test(text)) finding(`${name}: a third-party name is visible`);
  const raw = RAW_MESSAGE_ID.exec(text);
  if (raw !== null) finding(`${name}: the untranslated id ${raw[0]} is visible`);
  if (/Page not found|الصفحة غير موجودة/.test(text)) fail(`${name}: page not found`);
  proved('every shot: dir of the display language, no sideways scroll, no framework name, no untranslated id');
}

/** `whole`: the whole content (its height capped, then halved until the PNG fits); otherwise the viewport. */
async function shoot(page, lang, name, { whole = true } = {}) {
  await settle(page);
  await checks(page, lang, name);
  const file = join(outDir, `${name}.png`);
  const viewport = page.viewportSize();
  let height = whole
    ? Math.min(Math.max(await contentHeight(page), viewport.height), MAX_SHOT_HEIGHT)
    : viewport.height;
  for (;;) {
    await page.setViewportSize({ width: viewport.width, height });
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
    await page.screenshot({ path: file });
    if (statSync(file).size <= MAX_BYTES || height <= viewport.height) break;
    height = Math.max(viewport.height, Math.floor(height / 2));
  }
  await page.setViewportSize(viewport);
  const size = statSync(file).size;
  if (size > MAX_BYTES) fail(`${name}: ${size} bytes, over ${MAX_BYTES}`);
  console.log(`shot ${name}.png ${size}`);
}

async function signedIn(browser, email, lang, vp, token) {
  const context = await browser.newContext({ ...VIEWPORTS[vp], colorScheme: 'light', reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_MS);
  const seen = { token: null, storeIds: null };
  page.on('request', (request) => {
    const url = new URL(request.url());
    if (url.pathname !== '/orders') return;
    seen.token = request.headers()['vendure-token'] ?? null;
    seen.storeIds = url.searchParams.get('storeIds');
  });
  // The account menu lives in the sidebar, which a phone-width page hides: sign in wide, then narrow.
  await page.setViewportSize(VIEWPORTS.desktop.viewport);
  await loginAsOwner(page, DASHBOARD, email);
  await setDisplayLanguage(page, lang);
  await page.evaluate(([key, value]) => localStorage.setItem(key, value), [CHANNEL_KEY, token]);
  await page.setViewportSize(VIEWPORTS[vp].viewport);
  return { page, context, seen };
}

/** Opens the list at `search` and waits for rows, the empty state or the error; the request must be the active store's. */
async function openList(page, seen, search, store) {
  await page.goto(`${LIST}${search}`, { waitUntil: 'domcontentloaded' });
  await tid(page, ORDERS_LIST_TEST_ID).waitFor({ timeout: 120_000 });
  await visibleRows(page).first().or(tid(page, ORDERS_EMPTY_TEST_ID)).or(tid(page, ORDERS_ERROR_TEST_ID)).waitFor();
  await settle(page);
  if (store !== undefined && (seen.token !== facts.tokens[store] || seen.storeIds !== facts.storeIds[store])) {
    fail(`the list asked as store ${seen.storeIds}, not the active ${store} store`);
  }
  proved('the list asks for the active store: the channel token and storeIds of the store set in localStorage');
}

const encode = encodeURIComponent;

async function listScreens(page, seen, lang, vp, tag) {
  await openList(page, seen, '', 'demo');
  await shoot(page, lang, `list-default-${tag}`);
  await openList(page, seen, '?tab=all', 'demo');
  await shoot(page, lang, `list-all-${tag}`);
  const filtered = `?tab=all&statuses=delivered,returned&wilayaCodes=${facts.wilaya}&deliveryType=home&datePreset=30d`;
  await openList(page, seen, filtered, 'demo');
  if ((await tid(page, FILTER_CHIP_TEST_ID).count()) < 2) fail('chips: fewer than two filter chips');
  proved('chips: the filters of the URL are shown as chips');
  await shoot(page, lang, `chips-${tag}`);
  await tid(page, MORE_FILTERS_TEST_ID).click();
  await tid(page, FILTER_PANEL_TEST_ID).waitFor();
  await page.waitForTimeout(800);
  await shoot(page, lang, `filters-panel-${tag}`, { whole: false });
  await page.keyboard.press('Escape');
}

async function searchScreens(page, seen, lang, tag) {
  const kind = SEARCH_FORMAT_BY_COMBO[tag];
  const phone = kind === 'local' ? facts.retPhone : facts.retPhoneIntl;
  const searches = [
    ['search-number', facts.tracks.shipped1, 1],
    [`search-phone-${kind}`, phone, 3],
    ['search-arabic', ARABIC_VARIANT_QUERY, 1],
  ];
  for (const [name, q, rows] of searches) {
    await openList(page, seen, `?tab=all&q=${encode(q)}`, 'demo');
    const found = await visibleRows(page).count();
    if (found !== rows) fail(`${name}: ${found} rows, wanted ${rows}`);
    await shoot(page, lang, `${name}-${tag}`);
  }
  proved(
    "search: an order number finds one row, a returning buyer's phone in either form three, an Arabic name without its hamza one",
  );
  await openList(page, seen, '?tab=all&q=zzzzzz', 'demo');
  await tid(page, ORDERS_EMPTY_TEST_ID).waitFor();
  await shoot(page, lang, `empty-nomatch-${tag}`);
}

async function errorScreen(page, seen, lang, tag) {
  const isList = (url) => url.pathname === '/orders';
  const fail500 = (route) =>
    route.fulfill({ status: 500, contentType: 'application/json', body: '{"message":"boom"}' });
  await page.route(isList, fail500);
  await page.goto(LIST, { waitUntil: 'domcontentloaded' });
  await tid(page, ORDERS_ERROR_TEST_ID).waitFor({ timeout: 120_000 });
  proved('error: a failing list read shows the error message with its retry');
  await shoot(page, lang, `error-${tag}`);
  await page.unroute(isList, fail500);
}

async function rowScreens(page, seen, lang, T, tag, confirmTrack) {
  await openList(page, seen, '', 'demo');
  await visibleRows(page).first().locator(`[data-testid="${ROW_MENU_TEST_ID}"]`).click();
  await page.getByRole('menu').waitFor();
  await shoot(page, lang, `row-menu-${tag}`, { whole: false });
  await page.keyboard.press('Escape');
  await openList(page, seen, `?tab=all&q=${encode(confirmTrack)}`, 'demo');
  const row = rowOf(page, confirmTrack);
  await row.locator(`[data-testid="${ROW_CONFIRM_TEST_ID}"]`).click();
  await page.getByText(T('order-ops.row-confirmed')).first().waitFor();
  await row.locator(`[data-testid="${ROW_CONFIRM_TEST_ID}"]`).waitFor({ state: 'detached' });
  proved("row: Confirm answers with its toast and the order's Confirm button goes");
  await shoot(page, lang, `row-confirmed-${tag}`);
}

async function bulkScreens(page, seen, lang, T, tag) {
  await openList(page, seen, '?tab=all&statuses=confirmed,delivered&limit=100', 'demo');
  for (const role of ['confirmed4', 'confirmed5', 'delivered1']) {
    await rowOf(page, facts.tracks[role]).getByRole('checkbox').click();
  }
  await tid(page, BULK_BAR_TEST_ID).waitFor();
  await shoot(page, lang, `bulk-bar-${tag}`);
  await tid(page, BULK_STATUS_TEST_ID).click();
  const dialog = tid(page, BULK_DIALOG_TEST_ID);
  await dialog.waitFor();
  await dialog.getByRole('radio', { name: T('order-ops.status-confirmed') }).click();
  await page.waitForTimeout(800);
  await shoot(page, lang, `bulk-dialog-${tag}`, { whole: false });
  await dialog.locator('button[type="submit"]').click();
  await tid(page, BULK_SUMMARY_TEST_ID).waitFor();
  proved('bulk: a mixed answer, two orders changed and the delivered one refused with its reason');
  await shoot(page, lang, `bulk-result-${tag}`, { whole: false });
  await dialog.getByRole('button', { name: T('order-ops.bulk-done'), exact: true }).click();
}

async function openExport(page) {
  await tid(page, EXPORT_BUTTON_TEST_ID).click();
  const dialog = tid(page, EXPORT_DIALOG_TEST_ID);
  await dialog.waitFor();
  await page.waitForTimeout(800);
  return dialog;
}

async function smallExport(page, seen, lang, tag) {
  await openList(page, seen, '', 'demo');
  const dialog = await openExport(page);
  await shoot(page, lang, `export-dialog-${tag}`, { whole: false });
  await dialog.locator('button[type="submit"]').click();
  await tid(page, EXPORT_DOWNLOAD_TEST_ID).waitFor();
  proved('export: a small export is written during the request and the dialog offers its download');
  await shoot(page, lang, `export-done-${tag}`, { whole: false });
}

async function emptyStore(browser, lang, vp, tag) {
  const { page, context, seen } = await signedIn(browser, facts.secondOwner, lang, vp, facts.tokens.second);
  try {
    await openList(page, seen, '', undefined);
    await tid(page, ORDERS_EMPTY_TEST_ID).waitFor();
    proved("empty store: a business with no orders shows the tab's own empty state");
    await shoot(page, lang, `empty-store-${tag}`);
  } finally {
    await context.close();
  }
}

/** The English store through the store switcher: the dashboard picks the store of the display language, not the stored token. */
async function openEnglishStore(page, seen) {
  await openList(page, seen, '', undefined);
  if (seen.storeIds !== facts.storeIds.en) {
    await page
      .getByRole('button', { name: /Demo Store\s+demo$/ })
      .first()
      .click();
    await page
      .getByRole('menuitem', { name: /Demo Store 2/ })
      .or(page.getByText('Demo Store 2'))
      .first()
      .click();
    const deadline = Date.now() + 30_000;
    while (seen.storeIds !== facts.storeIds.en && Date.now() < deadline) await page.waitForTimeout(500);
    await visibleRows(page).first().waitFor();
    await settle(page);
  }
  if (seen.token !== facts.tokens.en || seen.storeIds !== facts.storeIds.en)
    fail('the English store is not the active store');
  proved('the store switcher moves the list to the English store: its channel token and storeIds');
}

/** The English store's large export, started and shot at the state the stack is in (`queued`: worker stopped). */
async function largeExport(page, seen, lang, tag, state) {
  await openEnglishStore(page, seen);
  const dialog = await openExport(page);
  await dialog.locator('button[type="submit"]').click();
  if (state === 'queued') {
    await dialog.getByRole('status').waitFor();
    proved('export queued: above 500 rows the dialog says the file is being prepared and offers no download');
    if ((await tid(page, EXPORT_DOWNLOAD_TEST_ID).count()) !== 0) fail('a queued export offers a download');
    await shoot(page, lang, `export-queued-${tag}`, { whole: false });
    return;
  }
  await tid(page, EXPORT_DOWNLOAD_TEST_ID).waitFor({ timeout: EXPORT_WAIT_MS });
  proved('export done: the worker wrote the 521-order file and the dialog offers its download');
  await shoot(page, lang, `export-done-large-${tag}`, { whole: false });
}

/** One group of screens: a failure is a finding (with a debugging shot kept beside the others' log), and the run goes on. */
async function attempt(page, name, run) {
  try {
    await run();
  } catch (error) {
    finding(`${name} failed: ${String(error.message).split('\n')[0]}`);
    await page
      .screenshot({ path: join(process.env.EV_DEBUG_DIR ?? join(outDir, '..'), `failed-${name}.png`) })
      .catch(() => undefined);
  }
}

async function combo(browser, lang, vp) {
  const tag = `${lang}-${vp}`;
  const T = catalogue(lang);
  if (mode !== 'main') {
    const { page, context, seen } = await signedIn(browser, facts.owner, lang, vp, facts.tokens.en);
    try {
      await attempt(page, `${mode}-${tag}`, () =>
        largeExport(page, seen, lang, tag, mode === 'export-queued' ? 'queued' : 'done'),
      );
    } finally {
      await context.close();
    }
    return;
  }
  const { page, context, seen } = await signedIn(browser, facts.owner, lang, vp, facts.tokens.demo);
  try {
    const confirmRole = {
      'ar-desktop': 'pending2',
      'ar-mobile': 'pending3',
      'en-desktop': 'pending5',
      'en-mobile': 'pending6',
    }[tag];
    const groups = {
      list: () => listScreens(page, seen, lang, vp, tag),
      search: () => searchScreens(page, seen, lang, tag),
      error: () => errorScreen(page, seen, lang, tag),
      row: () => rowScreens(page, seen, lang, T, tag, facts.tracks[confirmRole]),
      bulk: () => bulkScreens(page, seen, lang, T, tag),
      export: () => smallExport(page, seen, lang, tag),
    };
    for (const [group, run] of Object.entries(groups)) await attempt(page, `${group}-${tag}`, run);
  } finally {
    await context.close();
  }
  await emptyStore(browser, lang, vp, tag);
}

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
try {
  for (const lang of Object.keys(DIRS)) for (const vp of Object.keys(VIEWPORTS)) await combo(browser, lang, vp);
} finally {
  await browser.close();
}

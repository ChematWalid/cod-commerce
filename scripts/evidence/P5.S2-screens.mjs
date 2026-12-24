// Browser part of scripts/evidence/P5.S2.sh.
//
//   node P5.S2-screens.mjs <dashboard-url> <out-dir> <facts.json> <language-viewport>
//
// The demo owner on the tracking page: the list, filters and the filter panel, bulk actions and their dialogs, the export, the label PDF while
// the worker is paused (busy) and after, the parcel drawer's tabs, two final moves' confirmations and the order page
// whose status disagrees with its parcel. Each PNG goes to stdout as `shot <name>`.
// shortcut: the shot helpers repeat P5.S1-screens.mjs, which runs when imported; move them to lib/ on the next copy.
/* global process, console, document, window, NodeFilter, requestAnimationFrame, localStorage */
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import { fail, MAX_BYTES, root, STEP_TIMEOUT_MS } from './lib/p3-s4-browser.mjs';

const [target, outDir, factsFile, tag] = process.argv.slice(2);
if (!target || !outDir || !factsFile || !tag) throw new Error('usage: see the header of this file');
mkdirSync(outDir, { recursive: true });
const base = target.replace(/\/$/, '');
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const [lang, vp] = tag.split('-');

const { chromium } = createRequire(join(root, 'apps/server/package.json'))('playwright-core');
const OWNER = 'owner@demo.example.test';
const LICENCE_NOTICE = '[data-vendure-branding]';
const BANNED = /tassyir|tassya|vendure/i;
const RAW_MESSAGE_ID = /\b(carriers|order-ops|tracking|shell|settings)\.[a-z]+(-[a-z]+)+\b/;
const MAX_SHOT_HEIGHT = 3600;
const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};

const finding = (line) => console.error(`EVIDENCE FINDING: ${line}`);
const proved = (line) => console.error(line);

function poCatalogue(lang) {
  const entries = new Map();
  for (const file of ['carriers', 'order-ops', 'tracking']) {
    const po = readFileSync(join(root, `plugins/${file}/dashboard/i18n/${lang}.po`), 'utf8');
    for (const [, id, text] of po.matchAll(/^msgid "(.+)"\nmsgstr "(.*)"$/gm)) entries.set(id, text);
  }
  return (id) => entries.get(id) ?? fail(`no ${lang} message ${id}`);
}
/** The literal text before the first placeholder of a message, trimmed. */

const byTestId = (page, id) => page.locator(`[data-testid="${id}"]`);
const visible = (locator) => locator.filter({ visible: true }).first();

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: STEP_TIMEOUT_MS });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({
    content:
      '*, *::before, *::after { caret-color: transparent !important; animation: none !important; transition: none !important; }',
  });
}

const textOutsideNotice = (page) =>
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

/** The dashboard scrolls its content pane and dialogs, not the document: the viewport grows to the content (capped). */
async function withWholeContent(page, work) {
  const viewport = page.viewportSize();
  // With a dialog open only the dialog decides: the long list behind it would make a tall, heavy shot of nothing.
  const height = await page.evaluate(() => {
    const scrolls = (element) =>
      /(auto|scroll)/.test(window.getComputedStyle(element).overflowY) &&
      element.scrollHeight > element.clientHeight + 1;
    const dialogs = [...document.querySelectorAll('[role="dialog"], [role="alertdialog"]')];
    if (dialogs.length > 0) {
      return Math.ceil(Math.max(0, ...dialogs.filter(scrolls).map((element) => element.scrollHeight / 0.9 + 24)));
    }
    const bottoms = [...document.querySelectorAll('*')]
      .filter(scrolls)
      .map((element) => element.getBoundingClientRect().top + element.scrollHeight);
    return Math.ceil(Math.max(document.documentElement.scrollHeight, ...bottoms));
  });
  await page.setViewportSize({
    width: viewport.width,
    height: Math.min(Math.max(height, viewport.height), MAX_SHOT_HEIGHT),
  });
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  try {
    await work();
  } finally {
    await page.setViewportSize(viewport);
  }
}

async function shoot(page, name, lang, { whole = true } = {}) {
  await settle(page);
  const dir = await page.evaluate(() => document.documentElement.dir);
  if (dir !== (lang === 'ar' ? 'rtl' : 'ltr')) fail(`${name}: dir is ${dir}`);
  const overflow = await page.evaluate(() => {
    const dialogs = [...document.querySelectorAll('[role="dialog"]')];
    const inner = dialogs.map((element) => element.scrollWidth - element.clientWidth);
    return Math.max(document.documentElement.scrollWidth - window.innerWidth, 0, ...inner);
  });
  if (overflow > 1) finding(`${name}: ${overflow}px of horizontal overflow`);
  // The content pane scrolls by itself, so a list wider than the screen does not widen the document.
  const clipped = await page.evaluate(
    () =>
      [...document.querySelectorAll('[data-testid="tracking-row"]')].filter((row) => {
        const box = row.getBoundingClientRect();
        return box.width > 0 && (box.left < -1 || box.right > window.innerWidth + 1);
      }).length,
  );
  if (clipped > 0) finding(`${name}: ${clipped} rows wider than the screen`);
  const text = await textOutsideNotice(page);
  const banned = BANNED.exec(text);
  if (banned !== null) fail(`${name}: "${banned[0]}" is visible`);
  if (/Page not found/i.test(text)) fail(`${name}: "Page not found" is showing`);
  const raw = RAW_MESSAGE_ID.exec(text);
  if (raw !== null) fail(`${name}: the untranslated id ${raw[0]} is visible`);
  const file = join(outDir, `${name}.png`);
  if (whole) await withWholeContent(page, () => page.screenshot({ path: file }));
  else await page.screenshot({ path: file });
  const size = statSync(file).size;
  if (size > MAX_BYTES) fail(`${name}: ${size} bytes, over ${MAX_BYTES}`);
  proved('every shot: dir of the display language, no banned name, no "Page not found", no untranslated message id');
  console.log(`shot ${name}.png ${size}`);
}

const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });

async function signedIn(browser, email, lang, vp) {
  const context = await browser.newContext({ ...VIEWPORTS[vp], colorScheme: 'light', reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_TIMEOUT_MS);
  // The account menu lives in the sidebar, which a phone-width page hides: sign in wide, then narrow.
  await page.setViewportSize(VIEWPORTS.desktop.viewport);
  await loginAsOwner(page, base, email);
  await setDisplayLanguage(page, lang);
  await page.evaluate((token) => localStorage.setItem('vendure-selected-channel-token', token), facts.channelToken);
  await page.setViewportSize(VIEWPORTS[vp].viewport);
  return { page, context };
}

const T = poCatalogue(lang);
const order = (key) => facts.orders[key];
const button = (scope, id) => visible(scope.getByRole('button', { name: T(id), exact: true }));
const dialogOf = (page, title) =>
  page
    .getByRole('dialog')
    .filter({ hasText: T(title).split('{')[0].trim() })
    .last();
const worker = (verb) => execFileSync('docker', ['compose', verb, 'worker'], { stdio: 'ignore' });
const snap = (page, name, options) => shoot(page, `${name}-${tag}`, lang, options);

async function escape(page, dialog) {
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
}

async function openList(page, query = '?view=all') {
  await open(page, `/tracking${query}`);
  await byTestId(page, 'tracking-page').waitFor();
  await visible(byTestId(page, 'tracking-row')).waitFor();
}

async function tick(page, keys) {
  for (const key of keys) {
    const row = visible(byTestId(page, 'tracking-row').filter({ hasText: order(key).number }));
    await visible(row.getByRole('checkbox')).click();
  }
  await byTestId(page, 'tracking-bulk-bar').waitFor();
}

async function listShots(page) {
  await openList(page);
  await snap(page, 'tracking-list');
  await openList(page, '?view=all&late=1&dateFrom=2026-01-01');
  await snap(page, 'tracking-filters');
}

/** The check that a filter narrows the list: one stage picked in "More filters" leaves only its parcel. */
async function panelShots(page) {
  await openList(page);
  const rows = byTestId(page, 'tracking-row').filter({ visible: true });
  const before = await rows.count();
  await byTestId(page, 'tracking-more-filters').click();
  const panel = byTestId(page, 'tracking-filter-panel');
  await panel.getByRole('combobox', { name: T('tracking.filter-status'), exact: true }).click();
  await page.getByRole('option', { name: T('tracking.status-suspended'), exact: true }).click();
  await page.waitForURL(/status=suspended/);
  await snap(page, 'tracking-filter-panel', { whole: false });
  await button(panel, 'tracking.filters-done').click();
  await panel.waitFor({ state: 'hidden' });
  await rows.filter({ hasText: order('suspended').number }).waitFor();
  await page.waitForLoadState('networkidle', { timeout: STEP_TIMEOUT_MS });
  const after = await rows.count();
  if (before < 2 || after !== 1) fail(`the status filter shows ${after} of ${before} parcels, wanted 1`);
  proved('a filter picked in "More filters" narrows the list to its parcel');
  await snap(page, 'tracking-filtered');
}

async function bulkShots(page) {
  await openList(page);
  await tick(page, ['awaiting', 'desk', 'arabic']);
  const bar = byTestId(page, 'tracking-bulk-bar');
  await snap(page, 'tracking-bulk-bar', { whole: false });
  await button(bar, 'tracking.undispatch').click();
  const confirm = dialogOf(page, 'tracking.undispatch-title');
  await confirm.waitFor();
  await snap(page, 'tracking-confirm-undispatch', { whole: false });
  await escape(page, confirm);
  await button(bar, 'tracking.validate').click();
  const results = byTestId(page, 'tracking-results');
  await results.getByText(T('tracking.results-over'), { exact: true }).waitFor();
  await snap(page, 'tracking-results', { whole: false });
  await escape(page, results);
}

/** Starts a file with the worker paused, so the busy state holds for the shot. */
async function busyShot(page, dialog, startId, workingId, name) {
  worker('pause');
  try {
    await button(dialog, startId).click();
    await dialog.getByText(T(workingId), { exact: true }).waitFor();
    await snap(page, name, { whole: false });
  } finally {
    worker('unpause');
  }
}

async function fileShots(page) {
  await openList(page);
  await button(page, 'tracking.export').click();
  const exporting = dialogOf(page, 'tracking.export-title');
  // A file this small is made in the request: the dialog goes straight to its download.
  await button(exporting, 'tracking.export-start').click();
  await exporting.locator('a[download]').waitFor();
  await snap(page, 'tracking-export-ready', { whole: false });
  await escape(page, exporting);
  await tick(page, ['arabic', 'long']);
  await button(byTestId(page, 'tracking-bulk-bar'), 'tracking.print-labels').click();
  const labels = dialogOf(page, 'tracking.labels-title');
  await busyShot(page, labels, 'tracking.labels-make', 'tracking.labels-working', 'tracking-labels-busy');
  await labels.locator('a[target="_blank"]').waitFor();
  await snap(page, 'tracking-labels-ready', { whole: false });
  await escape(page, labels);
}

async function drawerShots(page) {
  await openList(page);
  const row = visible(byTestId(page, 'tracking-row').filter({ hasText: order('delivery').number }));
  await row
    .locator('button')
    .filter({ hasText: order('delivery').number })
    .click();
  const drawer = byTestId(page, 'tracking-drawer');
  await button(drawer, 'tracking.mark-delivered').waitFor();
  // The address the click wrote must open the same parcel again, as a shared link does.
  await page.reload({ waitUntil: 'domcontentloaded' });
  await button(drawer, 'tracking.mark-delivered').waitFor();
  proved("a parcel's link opens its drawer again after a reload");
  await snap(page, 'tracking-drawer-overview');
  for (const tab of ['history', 'notes']) {
    await drawer.getByRole('tab', { name: T(`tracking.tab-${tab}`), exact: true }).click();
    await snap(page, `tracking-drawer-${tab}`);
  }
  await button(drawer, 'tracking.mark-delivered').click();
  const confirm = dialogOf(page, 'tracking.deliver-title');
  await confirm.waitFor();
  await snap(page, 'tracking-confirm-deliver', { whole: false });
  await escape(page, confirm);
}

/** The drawer of a delivered parcel whose order stayed Confirmed: asked, never confirmed, so each run finds it so. */
async function closeShot(page) {
  // Quoted, as the app writes it: the router reads a bare long id as a rounded number (#663).
  await open(page, `/tracking?view=all&orderId=%22${order('disagree').id}%22`);
  const drawer = byTestId(page, 'tracking-drawer');
  await button(drawer, 'tracking.close-order').click();
  const confirm = dialogOf(page, 'tracking.close-title');
  await confirm.waitFor();
  await snap(page, 'tracking-confirm-close', { whole: false });
  await escape(page, confirm);
}

async function noticeShot(page) {
  await open(page, `/cod-orders/${order('disagree').id}`);
  const notice = page.getByText(T('carriers.shipment-order-disagrees'), { exact: true });
  await notice.waitFor();
  await snap(page, 'order-parcel-disagrees');
  proved('the order page says its status disagrees with the parcel');
}

async function checkShots(page) {
  for (const [key, id, name] of [
    ['desk', 'carriers.shipment-check-amount', 'order-parcel-check-amount'],
    ['province', 'carriers.shipment-check-not-shipped', 'order-parcel-check-not-shipped'],
  ]) {
    await open(page, `/cod-orders/${order(key).id}`);
    const notice = page.getByText(T(id), { exact: true });
    await notice.waitFor();
    if ((await notice.count()) !== 1)
      throw new Error(`${name}: the warning is on the page ${await notice.count()} times`);
    await snap(page, name);
    // Quoted, as the app writes it (#663).
    await open(page, `/tracking?view=all&orderId=%22${order(key).id}%22`);
    await byTestId(page, 'tracking-drawer').getByText(T(id), { exact: true }).waitFor();
    await snap(page, name.replace('order-parcel', 'tracking-drawer'));
  }
}

const browser = await chromium.launch();
try {
  const { page } = await signedIn(browser, OWNER, lang, vp);
  // Every step runs, so one run tells all that is broken; the driver's screenshot count then fails it.
  for (const step of [listShots, panelShots, bulkShots, fileShots, drawerShots, closeShot, noticeShot, checkShots]) {
    await step(page).catch((error) => {
      finding(`${tag} ${step.name}: ${error.message.split('\n').slice(0, 3).join(' ')}`);
      process.exitCode = 1;
    });
  }
} finally {
  await browser.close();
}

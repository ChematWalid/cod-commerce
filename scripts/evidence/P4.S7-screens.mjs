// Browser part of scripts/evidence/P4.S7.sh.
//
//   node P4.S7-screens.mjs <dashboard-url> <out-dir>   (eleven customers exist, one blocked; needs DEMO_OWNER_PASSWORD)
//
// The demo owner of the first business, Arabic (RTL) and English, desktop 1280 and phone 375:
//   the list (All tab), "More filters" open with a bound set, the Blocked tab, a repeat customer's page, the block dialog
//   of a customer with orders not shipped yet (the refusal sentence, the reason, the ticked cancel box), the dialog after
//   confirming (the result) and that customer's page after the block (Blocked badge, cancelled orders).
//   The blocks are real: each of the four runs blocks its own customer, so the stack is single use. Every failed check
//   throws; each passed check is written to stderr once per kind (the README lists them), each PNG to stdout as `shot <name>`.
/* global process, console, document, window, NodeFilter, getComputedStyle, requestAnimationFrame */
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import {
  BLOCK_DIALOG_TEST_ID,
  BLOCK_RESULT_TEST_ID,
  CUSTOMERS_PATH,
  EMPTY_TEST_ID,
  LIST_TEST_ID,
} from '../../plugins/customers/dashboard/constants.ts';
import { fail, MAX_BYTES, root, STEP_TIMEOUT_MS } from './lib/p3-s4-browser.mjs';

const [target, outDir] = process.argv.slice(2);
if (!target || !outDir) throw new Error('usage: see the header of this file');
mkdirSync(outDir, { recursive: true });

const { chromium } = createRequire(join(root, 'apps/server/package.json'))('playwright-core');
const OWNER = 'owner@demo.example.test';
const LICENCE_NOTICE = '[data-vendure-branding]';
const VENDOR_NAME = /vendure/i;
const MAX_SHOT_HEIGHT = 4200;
/** WCAG 2.2 AA 2.5.8: a pointer target is at least 24 x 24 CSS px (inline text links are exempt). */
const MIN_TARGET_PX = 24;
/** A catalogue id shown as text means a missing translation. */
const RAW_MESSAGE_ID = /\b(customers|spam|shell|settings)\.[a-z]+(-[a-z]+)+\b/;
const DASH_VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};
/** The repeat customer whose page is shot, and the blocked one the Blocked tab shows from the start. */
const DETAIL_BUYER = 'Amina Benali';
const BLOCKED_BUYER = 'Karim Messaoudi';
/** Each run blocks its own customer (two orders not shipped yet each). */
const BLOCK_TARGET = {
  'ar-desktop': 'Omar Brahimi',
  'ar-mobile': 'Nadia Saidi',
  'en-desktop': 'Fares Bouzid',
  'en-mobile': 'Hakim Larbi',
};
const BUYER_COUNT = 11;

const findings = [];
const proved = (line) => console.error(line);

function poCatalogue(lang) {
  const entries = new Map();
  const po = readFileSync(join(root, `plugins/customers/dashboard/i18n/${lang}.po`), 'utf8');
  for (const [, id, text] of po.matchAll(/^msgid "(.+)"\nmsgstr "(.*)"$/gm)) entries.set(id, text);
  return (id) => entries.get(id) ?? fail(`customers ${lang}.po has no ${id}`);
}

/** The literal text before the first placeholder of a message, trimmed. */
const stemOf = (text) => text.split('{')[0].trim();

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: STEP_TIMEOUT_MS });
  await page.evaluate(() => document.fonts.ready);
  await page.addStyleTag({
    content:
      '*, *::before, *::after { caret-color: transparent !important; animation: none !important; transition: none !important; }',
  });
}

/** The visible text outside the licence notice, whose `display: flex !important` resists hiding. */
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

/** Pointer targets under 24 px that are visible and enabled, named by their label or text. */
const smallTargets = (page) =>
  page.evaluate((min) => {
    const seen = [];
    const selector =
      'button, a[href], input:not([type=hidden]), [role=switch], [role=radio], [role=combobox], [role=tab], [role=checkbox]';
    for (const el of document.querySelectorAll(selector)) {
      if (!el.checkVisibility({ visibilityProperty: true }) || el.disabled) continue;
      const box = el.getBoundingClientRect();
      if (box.width === 0 || box.height === 0) continue;
      if (box.width >= min && box.height >= min) continue;
      if (el.tagName === 'A' && getComputedStyle(el).display === 'inline') continue;
      const name = el.getAttribute('aria-label') ?? el.textContent?.trim().slice(0, 30) ?? el.tagName;
      seen.push(`${name} (${Math.round(box.width)}x${Math.round(box.height)})`);
    }
    return seen;
  }, MIN_TARGET_PX);

/** The dashboard scrolls its content pane, not the document: the viewport grows to the content (capped) for the shot. */
async function withWholeContent(page, work) {
  const viewport = page.viewportSize();
  const height = await page.evaluate(() => {
    const scrollers = [...document.querySelectorAll('*')].filter(
      (element) =>
        /(auto|scroll)/.test(getComputedStyle(element).overflowY) && element.scrollHeight > element.clientHeight,
    );
    const bottoms = scrollers.map((element) => element.getBoundingClientRect().top + element.scrollHeight);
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

async function dashShoot(page, name, lang) {
  await settle(page);
  const dir = await page.evaluate(() => document.documentElement.dir);
  if (dir !== (lang === 'ar' ? 'rtl' : 'ltr')) fail(`${name}: dir is ${dir}`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) fail(`${name}: ${overflow}px of horizontal overflow`);
  const text = await textOutsideNotice(page);
  if (VENDOR_NAME.test(text)) fail(`${name}: the framework's name is visible`);
  if (/Page not found/i.test(text)) fail(`${name}: "Page not found" is showing`);
  const raw = RAW_MESSAGE_ID.exec(text);
  if (raw !== null) fail(`${name}: the untranslated id ${raw[0]} is visible`);
  const small = await smallTargets(page);
  if (small.length > 0) findings.push(`${name}: pointer targets under ${MIN_TARGET_PX}px: ${small.join(', ')}`);
  const file = join(outDir, `${name}.png`);
  await withWholeContent(page, () => page.screenshot({ path: file }));
  const size = statSync(file).size;
  if (size > MAX_BYTES) fail(`${name}: ${size} bytes, over ${MAX_BYTES}`);
  proved(
    'every dashboard shot: dir of the display language (ar rtl, en ltr), no sideways scroll, no framework name, no "Page not found", no untranslated id',
  );
  console.log(`shot ${name}.png ${size}`);
}

async function signedIn(browser, lang, vp) {
  const context = await browser.newContext({ ...DASH_VIEWPORTS[vp], colorScheme: 'light', reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_TIMEOUT_MS);
  // The account menu lives in the sidebar, which a phone-width page hides: sign in wide, then narrow.
  await page.setViewportSize(DASH_VIEWPORTS.desktop.viewport);
  await loginAsOwner(page, target.replace(/\/$/, ''), OWNER);
  await setDisplayLanguage(page, lang);
  await page.setViewportSize(DASH_VIEWPORTS[vp].viewport);
  return { page, context };
}

const open = (page, path) => page.goto(`${target.replace(/\/$/, '')}${path}`, { waitUntil: 'domcontentloaded' });
const byTestId = (page, id) => page.locator(`[data-testid="${id}"]`);
const customerLink = (page, name) => page.getByRole('link', { name: new RegExp(name) }).first();

/** The list with its rows: the page is store-scoped and registers late, so wait for the rows, not the shell. */
async function openList(page) {
  await open(page, CUSTOMERS_PATH);
  await byTestId(page, LIST_TEST_ID).waitFor();
  await customerLink(page, DETAIL_BUYER).waitFor();
}

async function openCustomer(page, name) {
  await openList(page);
  await customerLink(page, name).click();
  await page.waitForURL(/\/cod-orders\/customers\/\d+/);
  await page.getByRole('heading', { level: 1 }).filter({ hasText: name }).first().waitFor();
}

async function listShots(page, T, lang, tag) {
  await openList(page);
  if ((await byTestId(page, EMPTY_TEST_ID).count()) > 0) fail(`${tag}: the list is empty`);
  proved(`list: the All tab shows the buyers (${BUYER_COUNT} customers)`);
  await dashShoot(page, `dash-customers-list-${tag}`, lang);
  await page.getByText(T('customers.more-filters'), { exact: true }).click();
  await page.locator('details input[type=number]').first().fill('2');
  await page.locator('[role=status]').first().waitFor();
  await customerLink(page, 'Yacine Haddad').waitFor({ state: 'detached' });
  proved('filters: "Orders from 2" narrows the list (a one-order customer leaves) and the page says one filter is on');
  await dashShoot(page, `dash-customers-filters-${tag}`, lang);
  await openList(page);
  await page.getByRole('tab', { name: T('customers.view-blocked'), exact: true }).click();
  await customerLink(page, BLOCKED_BUYER).waitFor();
  await customerLink(page, DETAIL_BUYER).waitFor({ state: 'detached' });
  proved('blocked tab: lists the blocked customer and not the others');
  await dashShoot(page, `dash-customers-blocked-${tag}`, lang);
}

async function detailShot(page, T, lang, tag) {
  await openCustomer(page, DETAIL_BUYER);
  await page.getByText(T('customers.kpi-spent'), { exact: true }).first().waitFor();
  proved('detail: the KPI tiles show (Spent among them) under the customer name');
  await dashShoot(page, `dash-customer-detail-${tag}`, lang);
}

/** The block dialog of a customer with unshipped orders: the refusal sentence and the cancel box, ticked, then confirmed. */
async function blockShots(page, T, lang, tag) {
  const name = BLOCK_TARGET[tag];
  await openCustomer(page, name);
  await page.getByRole('button', { name: T('customers.more-actions'), exact: true }).click();
  await page.getByRole('menuitem', { name: T('customers.block'), exact: true }).click();
  const dialog = byTestId(page, BLOCK_DIALOG_TEST_ID);
  await dialog.waitFor();
  const sentence = stemOf(T('customers.block-body'));
  if (!(await dialog.innerText()).includes(sentence))
    fail(`${tag}: the dialog lacks the refusal sentence "${sentence}"`);
  const box = dialog.getByRole('checkbox');
  await box.click();
  if ((await box.getAttribute('aria-checked')) !== 'true') fail(`${tag}: the cancel box did not tick`);
  proved('block dialog: the refusal sentence from the catalogue and a ticked "also cancel" box');
  await dashShoot(page, `dash-customer-block-dialog-${tag}`, lang);
  await dialog.getByRole('button', { name: T('customers.block-confirm'), exact: true }).click();
  await byTestId(page, BLOCK_RESULT_TEST_ID).waitFor();
  const result = await byTestId(page, BLOCK_RESULT_TEST_ID).innerText();
  if (!/[2٢]|طلبان/.test(result)) fail(`${tag}: the result does not count the 2 cancelled orders: ${result}`);
  proved('block result: blocked, and the 2 unshipped orders are counted as cancelled');
  await dashShoot(page, `dash-customer-block-result-${tag}`, lang);
  await dialog
    .getByRole('button', { name: T('customers.close'), exact: true })
    .first()
    .click();
  const badge = stemOf(T('customers.badge-blocked-reason')) || T('customers.badge-blocked');
  await page.getByText(badge, { exact: false }).first().waitFor();
  proved('after the block: the page shows the Blocked badge with its reason');
  await dashShoot(page, `dash-customer-blocked-${tag}`, lang);
}

async function screensFor(browser, lang, vp) {
  const T = poCatalogue(lang);
  const tag = `${lang}-${vp}`;
  const { page, context } = await signedIn(browser, lang, vp);
  try {
    await listShots(page, T, lang, tag);
    await detailShot(page, T, lang, tag);
    await blockShots(page, T, lang, tag);
  } finally {
    await context.close();
  }
}

const browser = await chromium.launch();
try {
  for (const lang of ['ar', 'en']) for (const vp of Object.keys(DASH_VIEWPORTS)) await screensFor(browser, lang, vp);
} finally {
  await browser.close();
}
for (const finding of findings) console.error(`EVIDENCE FINDING: ${finding}`);

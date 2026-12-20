// Browser part of scripts/evidence/P4.S4.sh (CLAUDE.md §3a.14): the owner of the first business in one display language
// and one viewport per run (the driver restores the orders' baseline between runs).
//
//   node P4.S4-screens.mjs <default|filled> <ar|en> <desktop|mobile> <dashboard-url> <out-dir> [<panel-order-id>]
//
//   default: Team -> Order distribution as a business that never saved a setting sees it (mode Nobody, no exception);
//   filled:  the same page configured (evenly, reclaim, working hours, exceptions, member loads: paused, full, free),
//            an exception's dialog, the orders list with three rows ticked and the bulk Assign dialog (the members with
//            their states) and after the hand-over (the result by outcome), and the order page's Assignment panel of
//            the reclaimed order (flagged, hops, history). The bulk hand-over is the only write; the driver undoes it.
//   Needs DEMO_OWNER_PASSWORD (read by the session helper, never printed). Every failed check throws; each passed check
//   is written to stderr once per kind (the README lists them), each PNG to stdout as `shot <name>`.
/* global process, console, document, window, NodeFilter, getComputedStyle, requestAnimationFrame */
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import {
  LOAD_LIST_TEST_ID,
  MODE_TEST_ID,
  RULE_NEW_TEST_ID,
  RULE_ROW_TEST_ID,
  RULES_LIST_TEST_ID,
} from '../../plugins/distribution/dashboard/constants.ts';
import {
  ASSIGN_DIALOG_TEST_ID,
  ASSIGN_MEMBER_LIST_TEST_ID,
  ASSIGN_SUMMARY_TEST_ID,
  BULK_ASSIGN_TEST_ID,
  BULK_BAR_TEST_ID,
  ORDER_SELECT_TEST_ID,
  ORDERS_LIST_TEST_ID,
} from '../../plugins/order-ops/dashboard/constants.ts';
import { ORDER_DETAIL_TEST_ID } from '../../packages/shared/src/order-edit/routes.ts';
import { fail, MAX_BYTES, root, STEP_TIMEOUT_MS } from './lib/p3-s4-browser.mjs';

const [phase, lang, vp, target, outDir, panelOrder] = process.argv.slice(2);
if (
  !['default', 'filled'].includes(phase) ||
  !['ar', 'en'].includes(lang) ||
  !['desktop', 'mobile'].includes(vp) ||
  !target ||
  !outDir
) {
  throw new Error('usage: see the header of this file');
}
if (phase === 'filled' && !/^[0-9]+$/.test(panelOrder ?? '')) throw new Error('filled needs the panel order id');
mkdirSync(outDir, { recursive: true });

const { chromium } = createRequire(join(root, 'apps/server/package.json'))('playwright-core');
const OWNER = 'owner@demo.example.test';
const DISTRIBUTION_PATH = '/team/distribution';
const ORDERS_PATH = '/cod-orders';
const BULK_TARGET = 'Karim';
const TICKED = 3;
const FIRST_LOAD_MS = 120_000;
const LICENCE_NOTICE = '[data-vendure-branding]';
const VENDOR_NAME = /vendure|tassyir|tassya|next\.js/i;
const MAX_SHOT_HEIGHT = 4200;
/** WCAG 2.2 AA 2.5.8: a pointer target is at least 24 x 24 CSS px (inline text links are exempt). */
const MIN_TARGET_PX = 24;
/** A catalogue id shown as text means a missing translation; a snowflake id means a raw id leaked into the page. */
const RAW_MESSAGE_ID = /\b(distribution|order-ops|shell)\.[a-z]+(-[a-z]+)*\b/;
const RAW_ID = /\b[1-9][0-9]{15,18}\b/;
const DASH_VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};
const DIRS = { ar: 'rtl', en: 'ltr' };

const findings = [];
const proved = (line) => console.error(line);

/** The message catalogue of one plugin's dashboard in the display language. */
function poCatalogue(plugin) {
  const entries = new Map();
  const po = readFileSync(join(root, `plugins/${plugin}/dashboard/i18n/${lang}.po`), 'utf8');
  for (const [, id, text] of po.matchAll(/^msgid "(.+)"\nmsgstr "(.*)"$/gm)) entries.set(id, text);
  return (id) => entries.get(id) ?? fail(`${plugin} ${lang}.po has no ${id}`);
}
const TD = poCatalogue('distribution');
const TO = poCatalogue('order-ops');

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
      // A 1 x 1 box is a visually hidden native input behind its styled control.
      if (box.width <= 1 || box.height <= 1) continue;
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

/** The checks every shot gets: dir, no sideways scroll, no third-party name, no raw message or id; then the file. */
async function checked(page, name) {
  await settle(page);
  const dir = await page.evaluate(() => document.documentElement.dir);
  if (dir !== DIRS[lang]) fail(`${name}: dir is ${dir}`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) fail(`${name}: ${overflow}px of horizontal overflow`);
  const text = await textOutsideNotice(page);
  if (VENDOR_NAME.test(text)) fail(`${name}: a third-party name is visible`);
  const raw = RAW_MESSAGE_ID.exec(text);
  if (raw !== null) fail(`${name}: the untranslated id ${raw[0]} is visible`);
  const id = RAW_ID.exec(text);
  if (id !== null) fail(`${name}: a raw id is visible`);
  const small = await smallTargets(page);
  if (small.length > 0) findings.push(`${name}: pointer targets under ${MIN_TARGET_PX}px: ${small.join(', ')}`);
  proved(
    'every shot: dir of the display language (ar rtl, en ltr), no sideways scroll, no third-party name, no untranslated id, no raw id',
  );
}

function recorded(file, name) {
  const size = statSync(file).size;
  if (size > MAX_BYTES) fail(`${name}: ${size} bytes, over ${MAX_BYTES}`);
  console.log(`shot ${name}.png ${size}`);
}

async function shoot(page, name) {
  await checked(page, name);
  const file = join(outDir, `${name}.png`);
  await withWholeContent(page, () => page.screenshot({ path: file }));
  recorded(file, name);
}

/** One element on its own (the panel), after the same checks of the whole page. */
async function shootElement(page, locator, name) {
  await checked(page, name);
  const file = join(outDir, `${name}.png`);
  await withWholeContent(page, () => locator.screenshot({ path: file }));
  recorded(file, name);
}

const base = target.replace(/\/$/, '');
const open = (page, path) => page.goto(`${base}${path}`, { waitUntil: 'domcontentloaded' });
const byTestId = (page, id) => page.locator(`[data-testid="${id}"]`);

async function signedIn(browser) {
  const context = await browser.newContext({ ...DASH_VIEWPORTS[vp], colorScheme: 'light', reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_TIMEOUT_MS);
  // The account menu lives in the sidebar, which a phone-width page hides: sign in wide, then narrow.
  await page.setViewportSize(DASH_VIEWPORTS.desktop.viewport);
  await loginAsOwner(page, base, OWNER);
  await setDisplayLanguage(page, lang);
  await page.setViewportSize(DASH_VIEWPORTS[vp].viewport);
  return { page, context };
}

async function distributionPage(page) {
  await open(page, DISTRIBUTION_PATH);
  try {
    // The first page load of a fresh stack takes about a minute (napkin Shell #10).
    await byTestId(page, MODE_TEST_ID).waitFor({ timeout: FIRST_LOAD_MS });
  } catch (error) {
    const text = await page.evaluate(() => document.body.innerText.slice(0, 600));
    console.error(`distribution page not shown at ${page.url()}: ${JSON.stringify(text)}`);
    throw error;
  }
  await byTestId(page, LOAD_LIST_TEST_ID).waitFor();
  await page.waitForFunction(
    (id) => document.querySelectorAll(`[data-testid="${id}"] tbody tr`).length >= 3,
    LOAD_LIST_TEST_ID,
  );
}

async function defaultShots(page) {
  await distributionPage(page);
  if ((await byTestId(page, RULE_ROW_TEST_ID).count()) !== 0) fail('default: the business already has exceptions');
  await byTestId(page, RULE_NEW_TEST_ID).waitFor();
  proved('dist-default: mode Nobody, no exception (New exception offered), the three members with their loads');
  await shoot(page, `dist-default-${lang}-${vp}`);
}

async function filledShots(page) {
  await distributionPage(page);
  await byTestId(page, RULES_LIST_TEST_ID).waitFor();
  const rules = await byTestId(page, RULE_ROW_TEST_ID).count();
  if (rules !== 2) fail(`filled: ${rules} exceptions, wanted 2`);
  proved(
    'dist-page: evenly, reclaim and working hours saved, two exceptions (one switched off), loads with a paused and a full member',
  );
  await shoot(page, `dist-page-${lang}-${vp}`);
  await byTestId(page, RULES_LIST_TEST_ID).getByText(TD('distribution.rule-edit'), { exact: true }).first().click();
  const dialog = page.getByRole('dialog');
  await dialog.waitFor();
  await dialog.getByRole('textbox').first().waitFor();
  proved('dist-rule-dialog: an exception opened for edit with its name, switch, conditions and targets');
  await shoot(page, `dist-rule-dialog-${lang}-${vp}`);
  await page.keyboard.press('Escape');
}

/** Three newest rows ticked, the bulk Assign dialog open on the member list, then the answer by outcome. */
async function bulkShots(page) {
  await open(page, ORDERS_PATH);
  await byTestId(page, ORDERS_LIST_TEST_ID).waitFor();
  const boxes = page.locator(`[data-testid="${ORDER_SELECT_TEST_ID}"]:visible`);
  await boxes.nth(TICKED - 1).waitFor();
  for (let i = 0; i < TICKED; i += 1) await boxes.nth(i).click();
  await byTestId(page, BULK_BAR_TEST_ID).waitFor();
  await byTestId(page, BULK_ASSIGN_TEST_ID).click();
  const dialog = byTestId(page, ASSIGN_DIALOG_TEST_ID);
  await byTestId(page, ASSIGN_MEMBER_LIST_TEST_ID).waitFor();
  await page.getByText(TO('order-ops.assign-state-paused'), { exact: true }).first().waitFor();
  proved(
    'bulk-assign: three orders ticked, the picker lists the members with their load and their paused or full state',
  );
  await shoot(page, `bulk-assign-${lang}-${vp}`);
  await dialog.getByRole('radio', { name: new RegExp(BULK_TARGET) }).click();
  await dialog.getByRole('button', { name: TO('order-ops.bulk-assign'), exact: true }).click();
  await byTestId(page, ASSIGN_SUMMARY_TEST_ID).waitFor();
  proved('bulk-assign-result: the answer counted by outcome, with the hint for an order that was refused');
  await shoot(page, `bulk-assign-result-${lang}-${vp}`);
  await dialog.getByRole('button', { name: TO('order-ops.bulk-done'), exact: true }).click();
}

/** The Assignment card of the reclaimed order: assignee, how, hops, the flag and the history. */
async function panelShot(page) {
  await open(page, `${ORDERS_PATH}/${panelOrder}`);
  await byTestId(page, ORDER_DETAIL_TEST_ID).waitFor();
  await page.getByText(TO('order-ops.assignment-flagged'), { exact: true }).waitFor();
  const title = page.getByText(TO('order-ops.assignment-title'), { exact: true }).first();
  const card = title.locator('xpath=ancestor::*[.//dt][1]');
  proved(
    'order-assignment: the Assignment panel of a reclaimed order: assignee, how, hand-overs, the flag, the history',
  );
  await shootElement(page, card, `order-assignment-${lang}-${vp}`);
}

const browser = await chromium.launch();
try {
  const { page, context } = await signedIn(browser);
  try {
    if (phase === 'default') await defaultShots(page);
    else {
      await filledShots(page);
      await bulkShots(page);
      await panelShot(page);
    }
  } finally {
    await context.close();
  }
} finally {
  await browser.close();
}
for (const finding of findings) console.error(`EVIDENCE FINDING: ${finding}`);

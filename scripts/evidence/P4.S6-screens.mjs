// Browser part of scripts/evidence/P4.S6.sh.
//
//   node P4.S6-screens.mjs empty <dashboard-url> <out-dir>   (the store has no rule yet; needs DEMO_OWNER_PASSWORD)
//   node P4.S6-screens.mjs rules <dashboard-url> <out-dir>   (three rules and two RULE holds exist)
//
// The demo owner of the first business, Arabic (RTL) and English, desktop 1280 and phone 375:
//   empty: Settings -> Spam protection with the rules block empty (New rule and the ready-made rules);
//   rules: the same page with three rules (To Spam, Flag, a switched-off Always accept: move and switch controls),
//     the builder with a rule built by hand (wilaya 16 AND quantity 5 or more -> To Spam) after "Check against recent
//     orders", the builder opened from a ready-made rule, a server refusal shown on its row (a 3-digit phone prefix), an
//     edited saved rule with the unsaved-changes bar, and the held list with the RULE reason chip.
//   Nothing the browser does is saved: every builder shot ends without a successful save. Every failed check throws; each
//   passed check is written to stderr once per kind (the README lists them), each PNG to stdout as `shot <name>`.
/* global process, console, document, window, NodeFilter, getComputedStyle, requestAnimationFrame */
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import {
  HELD_DEVICES_TEST_ID,
  HELD_LIST_TEST_ID,
  RULE_ADD_CONDITION_TEST_ID,
  RULE_BAR_TEST_ID,
  RULE_CONDITION_TEST_ID,
  RULE_HINTS_TEST_ID,
  RULE_NAME_TEST_ID,
  RULE_ROW_TEST_ID,
  RULE_SAVE_TEST_ID,
  RULES_LIST_TEST_ID,
  RULES_NEW_TEST_ID,
} from '../../plugins/spam/dashboard/constants.ts';
import { fail, MAX_BYTES, root, STEP_TIMEOUT_MS } from './lib/p3-s4-browser.mjs';

const [mode, target, outDir] = process.argv.slice(2);
if (!['empty', 'rules'].includes(mode) || !target || !outDir) throw new Error('usage: see the header of this file');
mkdirSync(outDir, { recursive: true });

const { chromium } = createRequire(join(root, 'apps/server/package.json'))('playwright-core');
const OWNER = 'owner@demo.example.test';
const STORE_PAGES = '/stores/active/';
const HELD_PATH = '/cod-orders/spam';
const SETTINGS_PATH = 'settings/spam';
const NEW_RULE_PATH = 'settings/spam-rules/new';
const TEMPLATE_ID = 'in-app-fast-fill';
const HELD_BUYER = 'Rachid Amrani';
const LICENCE_NOTICE = '[data-vendure-branding]';
const VENDOR_NAME = /vendure/i;
const MAX_SHOT_HEIGHT = 4200;
/** WCAG 2.2 AA 2.5.8: a pointer target is at least 24 x 24 CSS px (inline text links are exempt). */
const MIN_TARGET_PX = 24;
/** A catalogue id shown as text means a missing translation. */
const RAW_MESSAGE_ID = /\b(spam|shell|settings)\.[a-z]+(-[a-z]+)+\b/;
const DASH_VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};
/** What the merchant types, per display language (the rule names are the merchant's own words). */
const BUILT_NAME = { en: 'Big orders to Algiers', ar: 'طلبات كبيرة إلى الجزائر' };
const PREFIX_NAME = { en: 'Phone prefix to watch', ar: 'بادئة هاتف للمراقبة' };
const SAVED_RULE_NAME = 'Big quantity in one wilaya';
const BAD_PREFIX = '055';

const findings = [];
const proved = (line) => console.error(line);

function poCatalogue(lang) {
  const entries = new Map();
  const po = readFileSync(join(root, `plugins/spam/dashboard/i18n/${lang}.po`), 'utf8');
  for (const [, id, text] of po.matchAll(/^msgid "(.+)"\nmsgstr "(.*)"$/gm)) entries.set(id, text);
  return (id) => entries.get(id) ?? fail(`spam ${lang}.po has no ${id}`);
}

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
      'button, a[href], input:not([type=hidden]), [role=switch], [role=radio], [role=combobox], [role=tab]';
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
  const raw = RAW_MESSAGE_ID.exec(text);
  if (raw !== null) fail(`${name}: the untranslated id ${raw[0]} is visible`);
  const small = await smallTargets(page);
  if (small.length > 0) findings.push(`${name}: pointer targets under ${MIN_TARGET_PX}px: ${small.join(', ')}`);
  const file = join(outDir, `${name}.png`);
  await withWholeContent(page, () => page.screenshot({ path: file }));
  const size = statSync(file).size;
  if (size > MAX_BYTES) fail(`${name}: ${size} bytes, over ${MAX_BYTES}`);
  proved(
    'every dashboard shot: dir of the display language (ar rtl, en ltr), no sideways scroll, no framework name, no untranslated id',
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
const openSettings = async (page) => {
  await open(page, `${STORE_PAGES}${SETTINGS_PATH}`);
  await page.waitForFunction(() => document.body.innerText.length > 0);
};

// --- the builder, driven the way a merchant does ----------------------------------------------------------------------
async function pickField(page, T, row, fieldId) {
  await row.getByRole('combobox', { name: T('spam.rule.condition-field'), exact: true }).click();
  await page.getByRole('option', { name: T(`spam.rule.field.${fieldId}`), exact: true }).click();
}

async function pickOp(page, T, row, opId) {
  await row.getByRole('combobox', { name: T('spam.rule.condition-op'), exact: true }).click();
  await page.getByRole('option', { name: T(`spam.rule.op.${opId}`), exact: true }).click();
}

async function newRule(page, T, query = '') {
  await open(page, `${STORE_PAGES}${NEW_RULE_PATH}${query}`);
  await byTestId(page, RULE_NAME_TEST_ID).waitFor();
  await byTestId(page, RULE_CONDITION_TEST_ID).first().waitFor();
}

/** wilaya 16 AND quantity 5 or more -> To Spam, then "Check against recent orders" with its result on screen. */
async function builtRule(page, T, lang) {
  await newRule(page, T);
  await byTestId(page, RULE_NAME_TEST_ID).fill(BUILT_NAME[lang]);
  const rows = byTestId(page, RULE_CONDITION_TEST_ID);
  await pickField(page, T, rows.nth(0), 'wilaya');
  // The picker lists each wilaya by name with its code: the row whose accessible name ends in 16.
  await page
    .getByRole('group', { name: T('spam.rule.value-wilayas'), exact: true })
    .getByRole('checkbox', { name: /16$/ })
    .click();
  await byTestId(page, RULE_ADD_CONDITION_TEST_ID).click();
  await pickField(page, T, rows.nth(1), 'quantity');
  await rows.nth(1).locator('input[type=number]').fill('5');
  await page.getByRole('radio', { name: T('spam.rule.action.spam') }).click();
  await page.getByRole('button', { name: T('spam.rule.hints-check'), exact: true }).click();
  await byTestId(page, RULE_HINTS_TEST_ID).waitFor();
  const result = await byTestId(page, RULE_HINTS_TEST_ID).innerText();
  if (!/3/.test(result)) fail(`built rule: the check does not name the 3 matching orders: ${result}`);
  await byTestId(page, RULE_BAR_TEST_ID).waitFor();
  proved(
    'rule-built: wilaya 16 AND quantity 5+ built by hand; "Check against recent orders" answers with 3 matching orders',
  );
}

/** A phone prefix of three digits, saved: the server refuses and the refusal shows on the row. */
async function refusedRule(page, T, lang) {
  await newRule(page, T);
  await byTestId(page, RULE_NAME_TEST_ID).fill(PREFIX_NAME[lang]);
  const row = byTestId(page, RULE_CONDITION_TEST_ID).first();
  await pickField(page, T, row, 'phone');
  await pickOp(page, T, row, 'starts_with');
  await row.locator('input[type=text], input:not([type])').last().fill(BAD_PREFIX);
  await row.locator('input[type=text], input:not([type])').last().press('Enter');
  await byTestId(page, RULE_SAVE_TEST_ID).click();
  await row.locator('[role=alert]').first().waitFor();
  if (page.url().includes('/spam-rules/new') === false)
    fail('rule-error: the page left the builder after a refused save');
  proved('rule-error: a 3-digit phone prefix is refused by the server and the refusal shows on its row, nothing saved');
}

/** A saved rule opened and edited: the bar of unsaved changes appears. */
async function editedRule(page) {
  await openSettings(page);
  await byTestId(page, RULES_LIST_TEST_ID).waitFor();
  await page.getByRole('link', { name: SAVED_RULE_NAME, exact: true }).first().click();
  await byTestId(page, RULE_NAME_TEST_ID).waitFor();
  await byTestId(page, RULE_NAME_TEST_ID).press('End');
  await byTestId(page, RULE_NAME_TEST_ID).pressSequentially(' 2');
  await byTestId(page, RULE_BAR_TEST_ID).waitFor();
  proved('rule-unsaved: editing a saved rule shows the unsaved-changes bar with Discard and Save');
}

async function screensFor(browser, lang, vp) {
  const T = poCatalogue(lang);
  const tag = `${lang}-${vp}`;
  const { page, context } = await signedIn(browser, lang, vp);
  try {
    await openSettings(page);
    if (mode === 'empty') {
      await page.getByText(T('spam.rule.empty'), { exact: true }).waitFor();
      await byTestId(page, RULES_NEW_TEST_ID).waitFor();
      await dashShoot(page, `dash-rules-empty-${tag}`, lang);
      return;
    }
    await byTestId(page, RULES_LIST_TEST_ID).waitFor();
    const rows = await byTestId(page, RULE_ROW_TEST_ID).count();
    if (rows !== 3) fail(`${tag}: ${rows} rule rows, wanted 3`);
    await dashShoot(page, `dash-rules-list-${tag}`, lang);
    await builtRule(page, T, lang);
    await dashShoot(page, `dash-rule-built-${tag}`, lang);
    await newRule(page, T, `?template=${TEMPLATE_ID}`);
    await dashShoot(page, `dash-rule-template-${tag}`, lang);
    await refusedRule(page, T, lang);
    await dashShoot(page, `dash-rule-error-${tag}`, lang);
    await editedRule(page);
    await dashShoot(page, `dash-rule-unsaved-${tag}`, lang);
    await open(page, HELD_PATH);
    await byTestId(page, HELD_LIST_TEST_ID).waitFor();
    await page.waitForFunction(
      ([id, text]) => document.querySelector(`[data-testid="${id}"]`)?.innerText.includes(text),
      [HELD_LIST_TEST_ID, HELD_BUYER],
    );
    // The chip names its rule ("Matched your rule: <name>"), or says the rule was deleted since the hold.
    const named = T('spam.reason-rule-named').split('{')[0];
    const deleted = T('spam.reason-rule-deleted');
    const list = byTestId(page, HELD_LIST_TEST_ID);
    const chips = (await list.getByText(named, { exact: false }).count()) + (await list.getByText(deleted).count());
    if (chips === 0) fail(`${tag}: no held order shows a rule reason ("${named}…" or "${deleted}")`);
    proved('held list: a held order shows the RULE reason chip, naming its rule, in its language');
    await dashShoot(page, `dash-held-rule-${tag}`, lang);
    // The same list with one row selected (the bulk bar), then the By device view: pair with P4.S5's dash-held-list / dash-held-devices.
    await page
      .getByRole('checkbox', { name: new RegExp(HELD_BUYER) })
      .first()
      .check();
    await page.getByText(T('spam.selected-count').split('{')[0], { exact: false }).first().waitFor();
    await dashShoot(page, `dash-held-list-${tag}`, lang);
    await page.getByRole('tab', { name: T('spam.view-devices') }).click();
    await byTestId(page, HELD_DEVICES_TEST_ID).waitFor();
    await dashShoot(page, `dash-held-devices-${tag}`, lang);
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

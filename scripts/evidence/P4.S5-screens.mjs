// Browser part of scripts/evidence/P4.S5.sh.
//
//   node P4.S5-screens.mjs storefront <storefront-port> <out-dir>   (needs EV_STORES_JSON, lib/p3-s4-catalog.sh)
//   node P4.S5-screens.mjs dashboard <dashboard-url> <out-dir>      (needs DEMO_OWNER_PASSWORD)
//
// storefront: the Arabic (RTL), English and French stores submit an order named "test" with the one-digit phone
//   0555555555 through the relay: the answer is 201, the spam engine holds it, and /success shows the "received" page with
//   its own heading (#344) and no order number; desktop 1280 and mobile 390.
// dashboard: the demo owner's held orders (List, By device) and Settings -> Spam protection, Arabic (RTL) and English,
//   desktop 1280 and mobile 390. Every failed check throws; each passed check is written to stderr once per kind (the
//   README lists them), each PNG to stdout as `shot <name>`.
/* global process, console, document, window, NodeFilter, getComputedStyle, requestAnimationFrame */
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import {
  HELD_DEVICES_TEST_ID,
  HELD_LIST_TEST_ID,
  SETTINGS_LEVEL_TEST_ID,
} from '../../plugins/spam/dashboard/constants.ts';
import {
  browserKit,
  catalogue,
  fail,
  factsFromEnv,
  forEveryStoreAndViewport,
  MAX_BYTES,
  root,
  STEP_TIMEOUT_MS,
  VIEWPORTS,
} from './lib/p3-s4-browser.mjs';

const [mode, target, outDir] = process.argv.slice(2);
if (!['storefront', 'dashboard'].includes(mode) || !target || !outDir)
  throw new Error('usage: see the header of this file');
mkdirSync(outDir, { recursive: true });

// The issue asks for 390 px phones.
VIEWPORTS.mobile.viewport.width = 390;

const HELD = 201;
const HELD_BUYER = { name: 'test', phone: '0555555555' };
const ORDER_NUMBER_TEST_ID = 'order-number';
const THIRD_PARTY = /tassyir|tassya|vendure|next\.js/i;
const findings = [];
const proved = (line) => console.error(line);

// --- storefront ------------------------------------------------------------------------------------------------------
async function localeRoot(page) {
  return page.evaluate(() => {
    const el = document.querySelector('.locale-root');
    return { lang: el?.getAttribute('lang') ?? null, dir: el?.getAttribute('dir') ?? null };
  });
}

/** The store's own shot: the locale root carries the store's language and direction (the html element is the platform's). */
async function storeShoot(kit, page, store, file) {
  await kit.settle(page);
  const seen = await localeRoot(page);
  if (seen.lang !== store.locale || seen.dir !== store.dir) {
    findings.push(`${file}: locale root is lang=${seen.lang} dir=${seen.dir}, expected ${store.locale} ${store.dir}`);
  }
  const text = await page.evaluate(() => document.body.innerText);
  if (THIRD_PARTY.test(text)) fail(`${file}: a third-party name is on the page`);
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  if (overflow > 1) fail(`${file}: the page scrolls sideways by ${overflow}px`);
  const path = join(outDir, `${file}.png`);
  await page.screenshot({ path });
  if (statSync(path).size > MAX_BYTES) fail(`${path} is over ${MAX_BYTES} bytes`);
  proved(
    'every storefront shot: the locale root carries the store language and direction, no third-party name, no sideways scroll',
  );
  console.log(`shot ${file}.png ${statSync(path).size}`);
}

async function receivedScreens(kit, page, store, name) {
  const t = catalogue(store.locale);
  await kit.recordTokens(page);
  await kit.fillCheckout(page, store);
  const status = await kit.submit(page, name('received'));
  if (status !== HELD) fail(`${name('received')}: the held submit answered ${status}, wanted ${HELD}`);
  await page
    .waitForFunction((title) => document.querySelector('h1')?.innerText.includes(title), t['success.receivedTitle'], {
      timeout: 30_000,
    })
    .catch(() => fail(`${name('received')}: the heading is not '${t['success.receivedTitle']}'`));
  if ((await page.getByTestId(ORDER_NUMBER_TEST_ID).count()) !== 0)
    fail(`${name('received')}: a held order shows a number`);
  proved(
    'received: a held submit (201, track null) opens /success with the "received" heading of its language and no order number',
  );
  await storeShoot(kit, page, store, name('received'));
}

async function storefrontScreens() {
  const facts = factsFromEnv();
  facts.buyer = HELD_BUYER;
  const kit = browserKit({ port: target, outDir, facts });
  await forEveryStoreAndViewport(facts, kit, (page, store, name) => receivedScreens(kit, page, store, name));
}

// --- dashboard -------------------------------------------------------------------------------------------------------
const { chromium } = createRequire(join(root, 'apps/server/package.json'))('playwright-core');
const OWNER = 'owner@demo.example.test';
const STORE_PAGES = '/stores/active/';
/** The held list is not store-scoped (shell tree leaf `orders.spam`); the settings leaf is. */
const HELD_PATH = '/cod-orders/spam';
const SETTINGS_PATH = 'settings/spam';
const MAX_SHOT_HEIGHT = 3200;
const LICENCE_NOTICE = '[data-vendure-branding]';
const VENDOR_NAME = /vendure/i;
/** A catalogue id shown as text means a missing translation. */
const RAW_MESSAGE_ID = /\b(spam|shell|settings)\.[a-z]+(-[a-z]+)+\b/;
const DASH_VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};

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

async function dashboardScreens() {
  const browser = await chromium.launch();
  try {
    for (const lang of ['ar', 'en']) {
      const T = poCatalogue(lang);
      for (const vp of Object.keys(DASH_VIEWPORTS)) {
        const { page, context } = await signedIn(browser, lang, vp);
        const tag = `${lang}-${vp}`;
        try {
          await open(page, HELD_PATH);
          await byTestId(page, HELD_LIST_TEST_ID).waitFor();
          // The table and the phone cards both render; one of them is hidden at any width.
          await page.waitForFunction(
            ([id, text]) => document.querySelector(`[data-testid="${id}"]`)?.innerText.includes(text),
            [HELD_LIST_TEST_ID, HELD_BUYER.name],
          );
          await dashShoot(page, `dash-held-list-${tag}`, lang);
          await page.getByRole('tab', { name: T('spam.view-devices') }).click();
          await byTestId(page, HELD_DEVICES_TEST_ID).waitFor();
          await dashShoot(page, `dash-held-devices-${tag}`, lang);
          await open(page, `${STORE_PAGES}${SETTINGS_PATH}`);
          await byTestId(page, SETTINGS_LEVEL_TEST_ID).waitFor();
          await dashShoot(page, `dash-spam-settings-${tag}`, lang);
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
}

if (mode === 'storefront') await storefrontScreens();
else await dashboardScreens();
for (const finding of findings) console.error(`EVIDENCE FINDING: ${finding}`);

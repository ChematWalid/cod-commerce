// The dashboard shot helpers of the evidence screens: sign-in in one language and viewport, and a shot that is refused
// when it shows a banned name, an untranslated message id, "Page not found" or the wrong text direction.
// P5.S1-screens.mjs and P5.S2-screens.mjs carry the same inline.
/* global console, process, document, window, NodeFilter, requestAnimationFrame, localStorage */
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import {
  loginAsOwner,
  loginAsSuperadmin,
  setDisplayLanguage,
} from '../../../apps/server/tests/browser/dashboard-session.ts';
import { fail, MAX_BYTES, root, STEP_TIMEOUT_MS } from './p3-s4-browser.mjs';

export const { chromium } = createRequire(join(root, 'apps/server/package.json'))('playwright-core');
const LICENCE_NOTICE = '[data-vendure-branding]';
const BANNED = /tassyir|tassya|vendure/i;
const RAW_MESSAGE_ID =
  /\b(carriers|order-ops|tracking|delivery-pricing|flags|shell|settings|simulator|catalog|inventory|returns|spam|customers|team|rbac|finance|profit)\.[a-z]+(-[a-z]+)+\b/;
const STILL_LOADING = '[data-slot="skeleton"], .animate-pulse, [aria-busy="true"]';
const MAX_SHOT_HEIGHT = 3600;
const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};

export const finding = (line) => console.error(`EVIDENCE FINDING: ${line}`);
export const proved = (line) => console.error(line);

/** The dashboard messages of `plugins` in `lang`, by id. */
export function poCatalogue(lang, plugins) {
  const entries = new Map();
  for (const plugin of plugins) {
    const po = readFileSync(join(root, `plugins/${plugin}/dashboard/i18n/${lang}.po`), 'utf8');
    for (const [, id, text] of po.matchAll(/^msgid "(.+)"\nmsgstr "(.*)"$/gm)) entries.set(id, text);
  }
  return (id) => entries.get(id) ?? fail(`no ${lang} message ${id}`);
}

export const byTestId = (page, id) => page.locator(`[data-testid="${id}"]`);
export const visible = (locator) => locator.filter({ visible: true }).first();

export async function switchOff(scope, name) {
  const toggle = scope.getByRole('switch', { name, exact: true });
  await toggle.click();
  if (await toggle.isChecked()) fail(`the switch "${name}" stays on`);
}

export const loaded = (page) =>
  page.waitForFunction(
    (loading) => ![...document.querySelectorAll(loading)].some((element) => element.checkVisibility()),
    STILL_LOADING,
  );

export async function settle(page, idle) {
  if (idle) await page.waitForLoadState('networkidle', { timeout: STEP_TIMEOUT_MS });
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
      const bodies = dialogs.flatMap((element) => [...element.querySelectorAll('.cod-dialog-scroll-body')]);
      return Math.ceil(
        Math.max(
          0,
          ...dialogs.filter(scrolls).map((element) => element.scrollHeight / 0.9 + 24),
          ...bodies.map((element) => window.innerHeight + element.scrollHeight - element.clientHeight),
        ),
      );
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

/** Saves `<outDir>/<name>.png`; `idle: false` for a caller that has waited for the shown content itself. */
export async function shoot(page, name, lang, options) {
  const { whole = true, idle = true } = options;
  await settle(page, idle);
  const dir = await page.evaluate(() => document.documentElement.dir);
  if (dir !== (lang === 'ar' ? 'rtl' : 'ltr')) fail(`${name}: dir is ${dir}`);
  const overflow = await page.evaluate(() => {
    const scrollers = [...document.querySelectorAll('[role="dialog"]')];
    for (let pane = document.querySelector('h1')?.parentElement; pane; pane = pane.parentElement) scrollers.push(pane);
    const inner = scrollers.map((element) => element.scrollWidth - element.clientWidth);
    return Math.max(document.documentElement.scrollWidth - window.innerWidth, 0, ...inner);
  });
  if (overflow > 1) finding(`${name}: ${overflow}px of horizontal overflow`);
  const text = await textOutsideNotice(page);
  const banned = BANNED.exec(text);
  if (banned !== null) fail(`${name}: "${banned[0]}" is visible`);
  if (/Page not found/i.test(text)) fail(`${name}: "Page not found" is showing`);
  const raw = RAW_MESSAGE_ID.exec(text);
  if (raw !== null) fail(`${name}: the untranslated id ${raw[0]} is visible`);
  const file = join(options.outDir, `${name}.png`);
  if (whole) await withWholeContent(page, () => page.screenshot({ path: file }));
  else await page.screenshot({ path: file });
  const size = statSync(file).size;
  if (size > MAX_BYTES) fail(`${name}: ${size} bytes, over ${MAX_BYTES}`);
  proved('every shot: dir of the display language, no banned name, no "Page not found", no untranslated message id');
  console.log(`shot ${name}.png ${size}`);
}

/** A signed-in page: an owner's by email, on the store of `channelToken`, or the superadmin's without one. */
export async function signedIn(browser, { base, lang, vp, email, channelToken }) {
  const context = await browser.newContext({ ...VIEWPORTS[vp], colorScheme: 'light', reducedMotion: 'reduce' });
  const page = await context.newPage();
  page.setDefaultTimeout(STEP_TIMEOUT_MS);
  // The account menu lives in the sidebar, which a phone-width page hides: sign in wide, then narrow.
  await page.setViewportSize(VIEWPORTS.desktop.viewport);
  if (email === undefined) await loginAsSuperadmin(page, base);
  else await loginAsOwner(page, base, email);
  await setDisplayLanguage(page, lang);
  if (channelToken !== undefined) {
    await page.evaluate((token) => localStorage.setItem('vendure-selected-channel-token', token), channelToken);
  }
  await page.setViewportSize(VIEWPORTS[vp].viewport);
  return { page, context };
}

/** Takes each walk as its member, `[email, channelToken, { name: walk }]`; a failed one is printed and the rest go on. */
export async function walkScreens(members, { base, tag }) {
  const [lang, vp] = tag.split('-');
  const browser = await chromium.launch();
  let failed = false;
  for (const [email, channelToken, walks] of members) {
    const { page, context } = await signedIn(browser, { base, lang, vp, email, channelToken });
    for (const [name, walk] of Object.entries(walks)) {
      try {
        await walk(page);
      } catch (error) {
        failed = true;
        finding(`${tag} ${name}: ${error.message.split('\n').slice(0, 4).join(' ')}`);
      }
    }
    await context.close();
  }
  await browser.close();
  if (failed) process.exit(1);
}

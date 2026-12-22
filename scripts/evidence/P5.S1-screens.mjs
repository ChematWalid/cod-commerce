// Browser part of scripts/evidence/P5.S1.sh.
//
//   node P5.S1-screens.mjs <dashboard-url> <out-dir> <phase> <facts.json> [language-viewport]
//
// Phases: `empty` (no account yet: the empty Carriers tab, the catalogue, the Private Courier form and a refusal in it),
// `main <lang-viewport>` (accounts, refund rates, delete, store default carrier, orders with bulk Dispatch, the agent
// dialog, the order before, the results, the order after), `cancelled` (the recall warning) and `checks` (focus, Escape,
// keyboard-only use of the dialog, and a member without orders.dispatch). The demo owner, Arabic (RTL) and English,
// desktop 1280 and phone 375. Passed checks go to stderr once, each PNG to stdout as `shot <name>`; what is wrong but
// does not stop the run is printed as `EVIDENCE FINDING`.
// shortcut: the shot helpers repeat P4.S7-screens.mjs, which runs when imported; move them to lib/ on a third copy.
/* global process, console, document, window, NodeFilter, requestAnimationFrame, localStorage */
import { execFileSync } from 'node:child_process';
import { existsSync, mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import { fail, MAX_BYTES, root, STEP_TIMEOUT_MS } from './lib/p3-s4-browser.mjs';

const [target, outDir, phase, factsFile, onlyTag] = process.argv.slice(2);
if (!target || !outDir || !phase) throw new Error('usage: see the header of this file');
mkdirSync(outDir, { recursive: true });
const base = target.replace(/\/$/, '');
const facts = existsSync(factsFile) ? JSON.parse(readFileSync(factsFile, 'utf8')) : null;

const { chromium } = createRequire(join(root, 'apps/server/package.json'))('playwright-core');
const OWNER = 'owner@demo.example.test';
const CLERK = 'orders@demo.example.test';
const LICENCE_NOTICE = '[data-vendure-branding]';
const BANNED = /tassyir|tassya|vendure/i;
/** A catalogue id shown as text means a missing translation. */
const RAW_MESSAGE_ID = /\b(carriers|order-ops|shell|settings)\.[a-z]+(-[a-z]+)+\b/;
const MAX_SHOT_HEIGHT = 3600;
const EXPRESS = '48HR 2 Express';
const COURIER = 'Centre courier';
const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 1, isMobile: true, hasTouch: true },
};
const TAGS = ['ar-desktop', 'ar-mobile', 'en-desktop', 'en-mobile'];

const finding = (line) => console.error(`EVIDENCE FINDING: ${line}`);
const proved = (line) => console.error(line);

function poCatalogue(lang) {
  const entries = new Map();
  for (const file of ['carriers', 'order-ops']) {
    const po = readFileSync(join(root, `plugins/${file}/dashboard/i18n/${lang}.po`), 'utf8');
    for (const [, id, text] of po.matchAll(/^msgid "(.+)"\nmsgstr "(.*)"$/gm)) entries.set(id, text);
  }
  return (id) => entries.get(id) ?? fail(`no ${lang} message ${id}`);
}
/** The literal text before the first placeholder of a message, trimmed. */
const stemOf = (text) => text.split('{')[0].trim();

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
  if (facts !== null) {
    await page.evaluate((token) => localStorage.setItem('vendure-selected-channel-token', token), facts.channelToken);
  }
  await page.setViewportSize(VIEWPORTS[vp].viewport);
  return { page, context };
}

async function withPage(browser, email, tag, work) {
  const [lang, vp] = tag.split('-');
  const { page, context } = await signedIn(browser, email, lang, vp);
  try {
    await work(page, poCatalogue(lang), lang);
  } finally {
    await context.close();
  }
}

// --- empty -------------------------------------------------------------------------------------------------------------
async function connectFormShots(page, T, lang, tag) {
  const name = lang === 'ar' ? 'موصّل خاص' : 'Private Courier';
  await byTestId(page, 'carriers-catalogue').getByRole('button', { name }).click();
  const form = byTestId(page, 'carriers-account-form');
  await form.waitFor();
  await shoot(page, `dash-carriers-connect-form-${tag}`, lang);
  await form.getByRole('button', { name: T('carriers.connect'), exact: true }).click();
  await form.getByText(T('carriers.field-required'), { exact: true }).first().waitFor();
  proved('connect form: submitting without an employee is refused under the field');
  await shoot(page, `dash-carriers-form-refusal-${tag}`, lang);
}

async function emptyPhase(browser) {
  for (const tag of TAGS) {
    await withPage(browser, OWNER, tag, async (page, T, lang) => {
      await open(page, '/delivery');
      await page.getByText(T('carriers.empty'), { exact: true }).waitFor();
      await shoot(page, `dash-carriers-empty-${tag}`, lang);
      await byTestId(page, 'carriers-add').click();
      await byTestId(page, 'carriers-catalogue').waitFor();
      await shoot(page, `dash-carriers-catalogue-${tag}`, lang);
      const soon = byTestId(page, 'carriers-catalogue').getByRole('button', { name: /Yalidine Express/ });
      await soon.click({ force: true });
      if ((await byTestId(page, 'carriers-account-form').count()) !== 0) fail(`${tag}: coming soon opened a form`);
      proved('catalogue: a coming-soon system does not open a form');
      await connectFormShots(page, T, lang, tag);
    });
  }
}

// --- accounts and settings ---------------------------------------------------------------------------------------------
async function accountShots(page, T, lang, tag) {
  await open(page, '/delivery');
  const account = (name) => visible(byTestId(page, 'carriers-account').filter({ hasText: name }));
  await account(EXPRESS).waitFor();
  await account(COURIER).waitFor();
  await shoot(page, `dash-carriers-list-${tag}`, lang);
  for (const [action, name] of [
    ['carriers.action-rates', 'rates'],
    ['carriers.action-delete', 'delete'],
  ]) {
    await account(COURIER).getByRole('button').last().click();
    await page.getByRole('menuitem', { name: T(action), exact: true }).click();
    const dialog = page.getByRole('dialog').or(page.getByRole('alertdialog'));
    await dialog.first().waitFor();
    await shoot(page, `dash-carriers-${name}-${tag}`, lang);
    await page.keyboard.press('Escape');
    await dialog.first().waitFor({ state: 'hidden' });
  }
}

async function settingsShot(page, lang, tag) {
  await open(page, '/settings');
  await byTestId(page, 'store-name').waitFor();
  await byTestId(page, 'store-default-carrier').click();
  await page.getByRole('option').filter({ hasText: EXPRESS }).click();
  await byTestId(page, 'store-default-carrier').scrollIntoViewIfNeeded();
  await shoot(page, `dash-store-default-carrier-${tag}`, lang);
  proved('store settings: the connected account can be chosen as the default carrier');
}

// --- dispatch ----------------------------------------------------------------------------------------------------------
async function tickOrders(page, orders) {
  await open(page, '/cod-orders?tab=all');
  for (const { number } of orders) {
    const row = visible(byTestId(page, 'order-ops-order-row').filter({ hasText: number }));
    await row.waitFor();
    await visible(row.locator('[data-testid="order-ops-order-select"]')).click();
  }
  await byTestId(page, 'order-ops-bulk-dispatch').waitFor();
}

async function chooseAgent(page, { number }) {
  const row = byTestId(page, 'carriers-dispatch').locator('li').filter({ hasText: number }).first();
  await row.getByRole('combobox').click();
  await page.getByRole('option').filter({ hasText: EXPRESS }).click();
}

async function orderPageShot(page, T, lang, { id, name, expected }) {
  await open(page, `/cod-orders/${id}`);
  await byTestId(page, 'carriers-shipment').getByText(T(expected), { exact: false }).first().waitFor();
  await shoot(page, name, lang);
}

async function dispatchShots(page, T, lang, tag) {
  const set = facts.orders[tag];
  const orders = [set.own, set.other, set.pending, set.badPhone];
  await orderPageShot(page, T, lang, {
    id: set.own.id,
    name: `dash-order-shipment-before-${tag}`,
    expected: 'carriers.shipment-none',
  });
  await tickOrders(page, orders);
  await shoot(page, `dash-orders-bulk-dispatch-${tag}`, lang, { whole: false });
  await byTestId(page, 'order-ops-bulk-dispatch').click();
  const dialog = byTestId(page, 'carriers-dispatch');
  await dialog.getByRole('combobox').nth(3).waitFor();
  const own = dialog.locator('li').filter({ hasText: set.own.number }).first().getByRole('combobox');
  if (!(await own.innerText()).includes(EXPRESS)) fail(`${tag}: the order's own carrier is not preselected`);
  proved("dispatch dialog: the order's own carrier is preselected");
  for (const order of orders.slice(1)) await chooseAgent(page, order);
  await shoot(page, `dash-dispatch-dialog-${tag}`, lang);
  await dialog.getByRole('button', { name: T('carriers.dispatch-submit'), exact: true }).click();
  await page
    .getByText(stemOf(T('carriers.dispatch-toast')))
    .first()
    .waitFor();
  await dialog.getByText(T('carriers.reason-not-confirmed'), { exact: true }).waitFor();
  await dialog.getByText(T('carriers.reason-wrong-phone'), { exact: true }).waitFor();
  await shoot(page, `dash-dispatch-results-${tag}`, lang);
  proved('results: 2 of 4 dispatched with a toast; the pending order and the wrong phone say why');
  await dialog
    .getByRole('button', { name: T('carriers.dispatch-close'), exact: true })
    .first()
    .click();
  await dialog.waitFor({ state: 'hidden' });
  await orderPageShot(page, T, lang, {
    id: set.own.id,
    name: `dash-order-shipment-after-${tag}`,
    expected: 'carriers.shipment-tracking-number',
  });
}

/** Test-only SQL on the evidence stack's Postgres (the driver's compose project is in the environment). */
const psql = (statement) =>
  execFileSync(
    'docker',
    [
      ...['compose', 'exec', '-T', 'postgres', 'sh', '-c'],
      'psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -At -c "$1"',
      ...['_', statement],
    ],
    { encoding: 'utf8' },
  ).trim();

// The order's lines point at its store too, so the move skips the foreign keys for this one statement; it is moved back.
const moveToStore = (orderId, storeId) => {
  const done = psql(
    `SET session_replication_role = replica; UPDATE cod_order SET "storeId" = ${storeId} WHERE id = ${orderId}`,
  );
  if (!done.endsWith('UPDATE 1')) fail(`moving order ${orderId}: ${done}`);
};

/** A ticked order leaves the member's reach before the dialog reads it, and the one left cannot go: none is sent. */
async function missingAndNoneShots(page, T, lang, tag) {
  const { pending, badPhone } = facts.orders[tag];
  await tickOrders(page, [pending, badPhone]);
  const storeId = psql(`SELECT "storeId" FROM cod_order WHERE id = ${badPhone.id}`);
  moveToStore(badPhone.id, facts.otherStore);
  try {
    await byTestId(page, 'order-ops-bulk-dispatch').click();
    const dialog = byTestId(page, 'carriers-dispatch');
    await dialog.getByText(T('carriers.reason-not-found'), { exact: true }).waitFor();
    await chooseAgent(page, pending);
    await shoot(page, `dash-dispatch-missing-order-${tag}`, lang);
    proved('dispatch dialog: an order it cannot read is named by its number and the reason');
    await dialog.getByRole('button', { name: T('carriers.dispatch-submit'), exact: true }).click();
    await page
      .getByText(stemOf(T('carriers.dispatch-toast-none')))
      .first()
      .waitFor();
    await dialog.getByText(T('carriers.reason-not-confirmed'), { exact: true }).waitFor();
    await shoot(page, `dash-dispatch-none-sent-${tag}`, lang);
    proved('a dispatch where nothing went says none was dispatched, not a success');
    await page.keyboard.press('Escape');
    await dialog.waitFor({ state: 'hidden' });
  } finally {
    moveToStore(badPhone.id, storeId);
  }
}

async function mainPhase(browser) {
  await withPage(browser, OWNER, onlyTag, async (page, T, lang) => {
    await accountShots(page, T, lang, onlyTag);
    await settingsShot(page, lang, onlyTag);
    await dispatchShots(page, T, lang, onlyTag);
    await missingAndNoneShots(page, T, lang, onlyTag);
  });
}

async function cancelledPhase(browser) {
  for (const tag of TAGS) {
    await withPage(browser, OWNER, tag, async (page, T, lang) => {
      await orderPageShot(page, T, lang, {
        id: facts.orders[tag].other.id,
        name: `dash-order-cancelled-parcel-${tag}`,
        expected: 'carriers.shipment-cancelled-recall',
      });
      proved('a cancelled order whose parcel is at the carrier shows the recall warning');
    });
  }
}

// --- focus, keyboard and permission checks -----------------------------------------------------------------------------
const focused = (page) =>
  page.evaluate(() => {
    const element = document.activeElement;
    if (element === null) return 'nothing';
    const name = element.getAttribute('aria-label') ?? element.textContent?.trim().slice(0, 40) ?? '';
    return `${element.tagName.toLowerCase()} "${name}" [${element.getAttribute('data-testid') ?? ''}]`;
  });
const isFocused = (locator) => locator.evaluate((element) => element === document.activeElement);

async function report(label, locator, page) {
  // Base UI returns focus after the dialog has closed.
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
  if ((await locator.count()) > 0 && (await isFocused(locator))) proved(`${label}: focus returns to the button`);
  else finding(`${label}: focus does not return to the button; it is on ${await focused(page)}`);
}

async function tabTo(page, locator, label) {
  for (let press = 0; press < 30; press += 1) {
    if (await isFocused(locator)) return;
    await page.keyboard.press('Tab');
  }
  fail(`keyboard: ${label} is not reached with Tab; focus is on ${await focused(page)}`);
}

async function keyboardChecks(page, T) {
  const order = facts.orders['ar-desktop'].badPhone;
  await open(page, `/cod-orders/${order.id}`);
  const button = byTestId(page, 'order-ops-detail-dispatch');
  const dialog = byTestId(page, 'carriers-dispatch');
  await button.focus();
  await page.keyboard.press('Enter');
  await dialog.getByRole('combobox').waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  proved('order page: Escape closes the dispatch dialog');
  await report('order page, after Escape', button, page);

  await button.focus();
  await page.keyboard.press('Enter');
  const select = dialog.getByRole('combobox');
  await select.waitFor();
  await tabTo(page, select, 'the agent select');
  await page.keyboard.press('Enter');
  await page.getByRole('option').first().waitFor();
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  await page.getByRole('option').first().waitFor({ state: 'hidden' });
  const submit = dialog.getByRole('button', { name: T('carriers.dispatch-submit'), exact: true });
  await tabTo(page, submit, 'Dispatch');
  await page.keyboard.press('Enter');
  await dialog.getByText(T('carriers.reason-wrong-phone'), { exact: true }).waitFor();
  const close = visible(dialog.getByRole('button', { name: T('carriers.dispatch-close'), exact: true }));
  await tabTo(page, close, 'Close');
  await page.keyboard.press('Enter');
  await dialog.waitFor({ state: 'hidden' });
  proved('keyboard only: the dialog opens, an agent is chosen, the order is sent, the answer is read and it closes');
  await report('order page, after Close', button, page);
}

async function bulkFocusCheck(page) {
  const set = facts.orders['ar-desktop'];
  await tickOrders(page, [set.badPhone, set.pending]);
  const button = byTestId(page, 'order-ops-bulk-dispatch');
  const dialog = byTestId(page, 'carriers-dispatch');
  await button.focus();
  await page.keyboard.press('Enter');
  await dialog.getByRole('combobox').first().waitFor();
  await page.keyboard.press('Escape');
  await dialog.waitFor({ state: 'hidden' });
  proved('orders list: Escape closes the dispatch dialog');
  await report('orders list bulk Dispatch, after Escape', button, page);
}

async function clerkChecks(page) {
  const set = facts.orders['ar-desktop'];
  await open(page, '/cod-orders?tab=all');
  await visible(byTestId(page, 'order-ops-order-row')).waitFor();
  const boxes = byTestId(page, 'order-ops-order-select').filter({ visible: true });
  if ((await boxes.count()) > 0) await boxes.first().click();
  await settle(page);
  if ((await byTestId(page, 'order-ops-bulk-dispatch').count()) > 0) finding('clerk: sees the bulk Dispatch button');
  for (const order of [set.badPhone, set.own]) {
    await open(page, `/cod-orders/${order.id}`);
    await page.getByText(order.number, { exact: false }).first().waitFor();
    await settle(page);
    const dispatch = await byTestId(page, 'order-ops-detail-dispatch').count();
    const card = await byTestId(page, 'carriers-shipment').count();
    if (dispatch + card > 0)
      finding(`clerk: order page shows ${dispatch} Dispatch button(s), ${card} shipment card(s)`);
  }
  proved(
    `a member without orders.dispatch (${await boxes.count()} row checkboxes on the list) was looked at on the list and on a confirmed and a dispatched order`,
  );
}

async function checksPhase(browser) {
  await withPage(browser, OWNER, 'en-desktop', async (page, T) => {
    await keyboardChecks(page, T);
    await bulkFocusCheck(page);
  });
  await withPage(browser, CLERK, 'en-desktop', (page) => clerkChecks(page));
}

const PHASES = { empty: emptyPhase, main: mainPhase, cancelled: cancelledPhase, checks: checksPhase };
const browser = await chromium.launch();
try {
  await PHASES[phase](browser);
} finally {
  await browser.close();
}

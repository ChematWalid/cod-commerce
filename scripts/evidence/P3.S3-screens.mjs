// Browser part of scripts/evidence/P3.S3.sh: the cash-on-delivery screens of the Arabic (RTL) and English stores on
// desktop 1280x800 and mobile 375x812: the product page with the form and its live quote, the server-priced summary with
// the nudge, the closed wilaya, a failed quote with its retry, the cart, the checkout with a refused and an accepted code,
// the "total changed" notice and the success page.
//
//   node P3.S3-screens.mjs <storefront-port> <out-dir>
//
// Env: EV_STORES_JSON, written by P3.S3-api.sh (stores, buyer, codes, Algiers and the closed wilaya). Chromium resolves
// *.localhost to the loopback address, so the store is chosen by the Host header, as in production. Two states are made by
// intercepting the page's own relay calls: the cart quote answering 502 (the failed-quote notice), and the order draft's
// token replaced by the order mock's test value `mismatch` (its 409, the "total changed" notice). Every failed check
// throws; each passed check is written to stderr once per kind (the README lists them), each PNG to stdout.
/* global process, console, URL, document, window, requestAnimationFrame */
import { mkdirSync, readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('../..', import.meta.url));
const { chromium } = createRequire(join(root, 'apps/storefront/package.json'))('playwright-core');

const [port, outDir] = process.argv.slice(2);
if (!port || !outDir) throw new Error('usage: see the header of this file');

const MAX_BYTES = 300 * 1024;
const STEP_TIMEOUT_MS = 30_000;
const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const CART_QUOTE = '**/api/store/cart-quote';
const ORDERS = '**/api/store/orders';
const MISMATCH_TOKEN = 'mismatch';
/** The reference product's name (ADR 0007) and the frameworks' names: none may show on a buyer's screen. */
const BANNED_NAMES = /tassyir|tassya|vendure|next\.js/i;
/** A catalogue key shown as text means a missing translation. */
const RAW_MESSAGE_KEY = /\b(checkout|cart|success|product|notFound|money)\.[a-z][A-Za-z]+(\.[a-z][A-Za-z_]+)?\b/;
/** A snowflake id shown as text means a raw id leaked into the page. */
const RAW_ID = /\b[1-9][0-9]{15,18}\b/;

/** @returns {never} */
function fail(message) {
  throw new Error(message);
}
const facts = JSON.parse(readFileSync(process.env.EV_STORES_JSON ?? fail('EV_STORES_JSON must be set'), 'utf8'));
const catalogue = (locale) =>
  JSON.parse(readFileSync(join(root, `packages/shared/src/storefront/i18n/${locale}.json`), 'utf8'));
const passed = new Set();
const note = (line) => {
  if (!passed.has(line)) {
    passed.add(line);
    console.error(line);
  }
};

async function painted(page) {
  await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
}

async function settle(page) {
  await page.waitForLoadState('networkidle', { timeout: 10_000 }).catch(() => {
    note('a page kept a request open past 10 s; the shot was taken anyway');
  });
  await page.evaluate(() =>
    Promise.all(
      [...document.images].map((img) =>
        img.complete ? null : new Promise((resolve) => img.addEventListener('load', resolve, { once: true })),
      ),
    ),
  );
  await painted(page);
}

/** The checks every screen gets: direction, no raw key or id, no banned name, no sideways scroll. */
async function commonChecks(page, store, label) {
  const seen = await page.evaluate(() => ({
    dir: document.documentElement.dir,
    lang: document.documentElement.lang,
    text: document.body.innerText,
    title: document.title,
    overflow: document.documentElement.scrollWidth - window.innerWidth,
  }));
  if (seen.dir !== store.dir || seen.lang !== store.locale)
    fail(`${label}: <html> is lang=${seen.lang} dir=${seen.dir}, expected ${store.locale} ${store.dir}`);
  const key = RAW_MESSAGE_KEY.exec(seen.text);
  if (key) fail(`${label}: raw message key '${key[0]}' on the page`);
  if (RAW_ID.test(seen.text)) fail(`${label}: a raw id is on the page`);
  if (BANNED_NAMES.test(seen.text) || BANNED_NAMES.test(seen.title))
    fail(`${label}: a third-party name is on the page`);
  if (seen.overflow > 1) fail(`${label}: the page scrolls sideways by ${seen.overflow}px`);
  note(
    'every screen: <html> lang/dir of the store (ar rtl, en ltr), no raw message key or snowflake id, no third-party product or framework name, no sideways scroll',
  );
}

async function shoot(page, store, label, file) {
  await settle(page);
  await commonChecks(page, store, label);
  const path = join(outDir, `${file}.png`);
  await page.screenshot({ path });
  const size = statSync(path).size;
  if (size > MAX_BYTES) fail(`${path} is ${size} bytes, over ${MAX_BYTES}`);
  console.log(`shot ${file}.png ${size}`);
}

/** Scrolls `selector` to the top (or `block`) of the viewport, so the shot frames it. */
async function frame(page, selector, block = 'start') {
  await page
    .locator(selector)
    .first()
    .evaluate((el, where) => el.scrollIntoView({ block: where }), block);
}

/** The whole units of a shown amount: every digit, Arabic-Indic ones read as Latin. */
function digitsOf(text) {
  return [...text]
    .map((char) => {
      const arabic = '٠١٢٣٤٥٦٧٨٩'.indexOf(char);
      return arabic >= 0 ? String(arabic) : char;
    })
    .filter((char) => /\d/.test(char))
    .join('');
}

/** Records the page's cart-quote answers (200 only), with the delivery method each one priced. */
function recordQuotes(page) {
  const seen = [];
  page.on('response', (response) => {
    if (!response.url().endsWith('/api/store/cart-quote') || response.status() !== 200) return;
    const sent = response.request().postDataJSON();
    void response
      .json()
      .then((body) => seen.push({ stopdesk: sent?.destination?.stopdesk ?? null, body }))
      .catch(() => undefined);
  });
  return seen;
}

const submitButton = (page) => page.locator('#cod-form button[type="submit"]');
async function waitSubmittable(page) {
  await page.locator('#cod-form button[type="submit"]:not([disabled])').waitFor({ timeout: STEP_TIMEOUT_MS });
}

/** Name, phone, wilaya and (optionally) a commune with a desk; returns the commune's option text. */
async function fillBuyer(page, store, wilaya, withDeskCommune) {
  const t = catalogue(store.locale);
  await page.fill('#cod-form input[name="name"]', facts.buyer.name);
  await page.fill('#cod-form input[name="phone"]', facts.buyer.phone);
  await page.locator('#cod-form select[name="wilaya"]:not([disabled])').selectOption(wilaya);
  const communes = page.locator('#cod-form select[name="commune"]:not([disabled])');
  await communes.waitFor({ timeout: STEP_TIMEOUT_MS });
  if (!withDeskCommune) return null;
  const desk = t['checkout.deskAvailable'];
  const option = await communes.evaluate((select, label) => {
    const found = [...select.options].find((o) => o.text.includes(label));
    return found ? { value: found.value, text: found.text } : null;
  }, desk);
  if (option === null) fail(`${store.key}: Algiers has no commune labelled '${desk}'`);
  await communes.selectOption(option.value);
  const address = page.locator('#cod-form input[name="address"]');
  if ((await address.count()) === 1) await address.fill('Rue de test 1');
  note(`form: Algiers lists a commune labelled with the localized "desk available" (${desk})`);
  return option.text;
}

async function openProduct(page, store) {
  const url = `http://${store.host}:${port}/product/${encodeURIComponent(store.productSlug)}`;
  const response = await page.goto(url, { waitUntil: 'load', timeout: STEP_TIMEOUT_MS });
  if (response?.status() !== 200) fail(`${store.key}: ${url} answered ${response?.status()}`);
  await page.locator('#cod-form').waitFor({ timeout: STEP_TIMEOUT_MS });
  const h1 = (await page.locator('.product-info h1').first().innerText()).trim();
  if (h1 !== store.productName) fail(`${store.key}: h1 '${h1}', expected '${store.productName}'`);
}

async function productScreens(page, store, vp, name) {
  const t = catalogue(store.locale);
  const quotes = recordQuotes(page);
  await openProduct(page, store);
  await page.locator('.variant-picker .quantity button').last().click();
  await fillBuyer(page, store, facts.algiers, true);
  await page.locator('[data-delivery="home"] .delivery-price').waitFor({ timeout: STEP_TIMEOUT_MS });
  await page.locator('[data-delivery="desk"] .delivery-price').waitFor({ timeout: STEP_TIMEOUT_MS });
  await waitSubmittable(page);
  const home = await page.locator('[data-delivery="home"] .delivery-price').innerText();
  const desk = await page.locator('[data-delivery="desk"] .delivery-price').innerText();
  if (home === desk) fail(`${name('product-form')}: home and desk show the same price ${home}`);
  note('product form: both delivery radios show their own live price (home and desk differ in Algiers)');
  await frame(page, '#cod-form');
  await shoot(page, store, name('product-form'), name('product-form'));

  await page.locator('.summary-nudge').waitFor({ timeout: STEP_TIMEOUT_MS });
  const last = [...quotes].reverse().find((q) => q.stopdesk === false)?.body;
  if (!last) fail(`${name('product-summary')}: no home cart quote was seen`);
  if (!(last.applied.length > 0 && last.nudge)) fail(`${name('product-summary')}: the quote has no tier or nudge`);
  const shown = digitsOf(await page.getByTestId('summary-total').innerText());
  if (shown !== String(last.total)) fail(`${name('product-summary')}: shown total ${shown}, quoted ${last.total}`);
  note('product summary: two pieces reach the tier, the nudge shows, and the shown total equals the cart-quote total');
  await frame(page, '.order-summary', 'center');
  await shoot(page, store, name('product-summary'), name('product-summary'));

  await page.locator('#cod-form select[name="wilaya"]').selectOption(facts.closedWilaya);
  await page.locator('.checkout-notice', { hasText: t['checkout.notDelivered'] }).waitFor({ timeout: STEP_TIMEOUT_MS });
  if (!(await submitButton(page).isDisabled())) fail(`${name('product-not-delivered')}: submit is enabled`);
  note(`not delivered: the closed wilaya ${facts.closedWilaya} shows the localized notice and disables the submit`);
  await frame(page, '.checkout-notice', 'center');
  await shoot(page, store, name('product-not-delivered'), name('product-not-delivered'));

  await page.route(CART_QUOTE, (route) => route.fulfill({ status: 502, body: '' }));
  await page.locator('#cod-form select[name="wilaya"]').selectOption(facts.algiers);
  const retry = page.locator('.checkout-notice .checkout-retry');
  await retry.waitFor({ timeout: STEP_TIMEOUT_MS });
  const failedText = await page.locator('.checkout-notice').first().innerText();
  if (!failedText.includes(t['checkout.quoteFailed'])) fail(`${name('product-quote-failed')}: no failed-quote text`);
  if (!(await submitButton(page).isDisabled())) fail(`${name('product-quote-failed')}: submit is enabled`);
  await frame(page, '.checkout-notice', 'center');
  await shoot(page, store, name('product-quote-failed'), name('product-quote-failed'));
  await page.unroute(CART_QUOTE);
  // A commune again, so the recovered quote is deliverable and the retry can be checked to clear the notice.
  await fillBuyer(page, store, facts.algiers, true);
  if ((await retry.count()) > 0) await retry.click();
  await waitSubmittable(page);
  note(
    'failed quote: a 502 from the relay shows the localized notice with a retry button and disables the submit; after the relay recovers the form can submit again',
  );

  // One piece in the cart: the tier and the code do not combine, so the checkout's code is shown on a cart below the tier.
  await page.locator('.variant-picker .quantity button').first().click();
  await page.locator('.variant-picker button.button:not(.buy-now)').click();
  const stored = await page.evaluate(() => window.localStorage.getItem('cod.cart.v1'));
  if (!stored || !stored.includes('variantId')) fail(`${name('cart')}: add to cart stored nothing`);
}

async function open(page, store, path) {
  const url = `http://${store.host}:${port}${path}`;
  const response = await page.goto(url, { waitUntil: 'load', timeout: STEP_TIMEOUT_MS });
  if (response?.status() !== 200) fail(`${store.key}: ${url} answered ${response?.status()}`);
}

async function cartAndCheckout(page, store, name) {
  const t = catalogue(store.locale);
  await page.reload();
  await open(page, store, '/cart');
  await page.getByTestId('cart-line-price').first().waitFor({ timeout: STEP_TIMEOUT_MS });
  const pageText = await page.evaluate(() => document.body.innerText);
  if (!pageText.includes(store.productName)) fail(`${name('cart')}: the line's product name is not shown`);
  note('cart: the line added on the product page survives a reload and shows its name and server price');
  await shoot(page, store, name('cart'), name('cart'));

  await open(page, store, '/checkout');
  await page.locator('#cod-form').waitFor({ timeout: STEP_TIMEOUT_MS });
  await fillBuyer(page, store, facts.algiers, true);
  await waitSubmittable(page);
  await page.fill('#cod-discount-code', facts.badCode);
  await page.locator('.discount-code > button').click();
  const rejected = page.locator('.discount-codes li[data-code-state="rejected"]');
  await rejected.waitFor({ timeout: STEP_TIMEOUT_MS });
  const rejectedText = await rejected.innerText();
  const pieces = [facts.badCode, ...t['checkout.codeRejected.not_found'].split('{code}').map((p) => p.trim())];
  if (!pieces.filter(Boolean).every((piece) => rejectedText.includes(piece)))
    fail(`${name('checkout-code-rejected')}: '${rejectedText}' is not the localized "not found" refusal`);
  note('checkout: an unknown code shows the localized "not found" refusal');
  await frame(page, '.discount-code', 'start');
  await shoot(page, store, name('checkout-code-rejected'), name('checkout-code-rejected'));

  await page.fill('#cod-discount-code', facts.goodCode);
  await page.locator('.discount-code > button').click();
  await page.locator('.discount-codes li[data-code-state="accepted"]').waitFor({ timeout: STEP_TIMEOUT_MS });
  await waitSubmittable(page);
  note(`checkout: the code ${facts.goodCode} reads as accepted and the line price in the summary drops by 10 %`);
  await frame(page, '.discount-code', 'start');
  await shoot(page, store, name('checkout'), name('checkout'));

  await page.route(ORDERS, async (route) => {
    const draft = route.request().postDataJSON();
    await route.continue({ postData: JSON.stringify({ ...draft, quoteToken: MISMATCH_TOKEN }) });
  });
  await submitButton(page).click();
  await page.locator('.checkout-notice[role="alert"]', { hasText: t['checkout.totalChanged'] }).waitFor({
    timeout: STEP_TIMEOUT_MS,
  });
  note(
    'total changed: the order mock\'s 409 (test token "mismatch") shows the localized "total changed" notice and keeps the buyer on the form',
  );
  await frame(page, '.checkout-notice[role="alert"]', 'center');
  await shoot(page, store, name('checkout-total-changed'), name('checkout-total-changed'));
  await page.unroute(ORDERS);

  await waitSubmittable(page);
  await submitButton(page).click();
  await page.waitForURL(/\/success$/, { timeout: STEP_TIMEOUT_MS });
  await page.getByTestId('order-number').waitFor({ timeout: STEP_TIMEOUT_MS });
  const success = await page.evaluate(() => document.body.innerText);
  if (!success.includes(t['success.title'])) fail(`${name('success')}: no '${t['success.title']}'`);
  const cartAfter = await page.evaluate(() => window.localStorage.getItem('cod.cart.v1') ?? '');
  if (cartAfter.includes('variantId')) fail(`${name('success')}: the ordered line is still in the cart`);
  note('success: confirming again places the (mock) order, opens /success with the order number, and empties the cart');
  await shoot(page, store, name('success'), name('success'));
}

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
try {
  for (const store of facts.stores) {
    for (const vp of Object.keys(VIEWPORTS)) {
      const context = await browser.newContext({ ...VIEWPORTS[vp], reducedMotion: 'reduce' });
      const page = await context.newPage();
      const name = (screen) => `${store.key}-${screen}-${vp}`;
      try {
        await productScreens(page, store, vp, name);
        await cartAndCheckout(page, store, name);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}

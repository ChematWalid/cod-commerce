// Browser part of scripts/evidence/P3.S4a.sh: the live order submit of the Arabic (RTL) and English stores on desktop
// 1280x800 and mobile 375x812: the filled checkout with its Turnstile frame, the frame itself, the challenge page of the
// challenge host, the 429 notice and /success with the order number. The order really goes through the storefront's relay,
// the api's intake and the siteverify stub (which is told, per store, what a genuine token of that store reports).
//
//   node P3.S4a-screens.mjs <storefront-port> <out-dir>
//
// Env: EV_STORES_JSON, written by P3.S4a-api.sh (stores with their ids, buyer, challenge host, the stub's control URL).
// Chromium resolves *.localhost to the loopback address, so a store and the challenge page are chosen by the Host, as in
// production. The widget is Cloudflare's own, loaded from its script on the challenge page with the always-passing TEST
// site key. One state is made by intercepting the page's own relay call: the order route answering 429 with a
// Retry-After of 30 (the api never answers 429 on intake, D3410). Every failed check throws; each passed check is written
// to stderr once per kind (the README lists them), each PNG to stdout.
/* global process, console, URL, document, window, requestAnimationFrame, fetch */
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
const ORDERS = '**/api/store/orders';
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

async function open(page, store, path) {
  const url = `http://${store.host}:${port}${path}`;
  const response = await page.goto(url, { waitUntil: 'load', timeout: STEP_TIMEOUT_MS });
  if (response?.status() !== 200) fail(`${store.key}: ${url} answered ${response?.status()}`);
}

const THROTTLE_SECONDS = 30;
const TOKEN_WAIT_MS = 45_000;
const ORDER_NUMBER = /\d{8}/;

/** Records every token message the challenge frame posts to the checkout page: the token's length, `0` for a cleared one. */
async function recordTokens(page) {
  await page.addInitScript(() => {
    window.__tokenLengths = [];
    window.addEventListener('message', (event) => {
      const data = event.data;
      if (data && data.type === 'cod-turnstile' && typeof data.token === 'string')
        window.__tokenLengths.push(data.token.length);
    });
  });
}

/** Waits until the challenge frame has handed the page a token (more of them than `after`), and returns how many came. */
async function waitForToken(page, label, after = 0) {
  await page
    .waitForFunction((n) => window.__tokenLengths.filter((l) => l > 0).length > n, after, { timeout: TOKEN_WAIT_MS })
    .catch(() =>
      fail(
        `${label}: the challenge frame handed no token within ${TOKEN_WAIT_MS} ms (is the widget script reachable?)`,
      ),
    );
  return page.evaluate(() => window.__tokenLengths.filter((l) => l > 0).length);
}

/** Tells the stub what a genuine token of this store reports (hostname of the challenge page, the flow, the store). */
async function stubAnswersForStore(store) {
  const answer = {
    success: true,
    hostname: facts.challengeHost,
    action: facts.action,
    cdata: store.storeId,
    'error-codes': [],
  };
  const response = await fetch(`${facts.stubUrl}/__answer`, { method: 'POST', body: JSON.stringify(answer) });
  if (!response.ok) fail(`the stub refused its answer for ${store.key}`);
}

/** The cart of the store's product, one piece, then the checkout filled with the buyer. */
async function fillCheckout(page, store) {
  await openProduct(page, store);
  await page.locator('.variant-picker button.button:not(.buy-now)').click();
  const stored = await page.evaluate(() => window.localStorage.getItem('cod.cart.v1'));
  if (!stored || !stored.includes('variantId')) fail(`${store.key}: add to cart stored nothing`);
  await open(page, store, '/checkout');
  await page.locator('#cod-form').waitFor({ timeout: STEP_TIMEOUT_MS });
  await fillBuyer(page, store, facts.algiers, true);
  await waitSubmittable(page);
}

async function openProduct(page, store) {
  const url = `http://${store.host}:${port}/product/${encodeURIComponent(store.productSlug)}`;
  const response = await page.goto(url, { waitUntil: 'load', timeout: STEP_TIMEOUT_MS });
  if (response?.status() !== 200) fail(`${store.key}: ${url} answered ${response?.status()}`);
  await page.locator('.variant-picker').waitFor({ timeout: STEP_TIMEOUT_MS });
}

/** What the frame looks like on the page: the iframe is there, visible, and its box is not clipped by the viewport width. */
async function checkFrame(page, store, label) {
  const frame = page.locator('iframe.turnstile-frame');
  await frame.waitFor({ timeout: STEP_TIMEOUT_MS });
  const src = new URL(await frame.getAttribute('src'));
  if (src.origin !== `http://${facts.challengeHost}:${port}`) fail(`${label}: the frame points at ${src.origin}`);
  if (src.searchParams.get('parent') !== `http://${store.host}:${port}`)
    fail(`${label}: the frame's parent is not the store page`);
  const title = await frame.getAttribute('title');
  if (title !== catalogue(store.locale)['checkout.securityCheck']) fail(`${label}: the frame title is '${title}'`);
  const box = await frame.boundingBox();
  if (box === null || box.width < 1 || box.height < 1) fail(`${label}: the frame has no box`);
  const viewport = page.viewportSize();
  if (box.x < -1 || box.x + box.width > viewport.width + 1) fail(`${label}: the frame leaves the viewport sideways`);
  note(
    'checkout: the framed challenge page is the challenge host\'s, is told its store page as the parent, carries the localized "security check" title and stays inside the viewport width',
  );
}

async function checkoutScreens(page, store, name) {
  const t = catalogue(store.locale);
  await recordTokens(page);
  const orderRequests = [];
  page.on('request', (request) => {
    if (request.method() === 'POST' && request.url().endsWith('/api/store/orders'))
      orderRequests.push(request.postDataJSON());
  });
  await fillCheckout(page, store);
  // Cloudflare renders its widget once the frame is in view, so the frame is scrolled to before a token is waited for.
  await frame(page, 'iframe.turnstile-frame', 'center');
  const first = await waitForToken(page, name('turnstile-frame'));
  await checkFrame(page, store, name('turnstile-frame'));
  await shoot(page, store, name('turnstile-frame'), name('turnstile-frame'));
  await frame(page, '#cod-form button[type="submit"]', 'end');
  await shoot(page, store, name('checkout-submit'), name('checkout-submit'));

  await page.route(ORDERS, (route) =>
    route.fulfill({ status: 429, headers: { 'Retry-After': String(THROTTLE_SECONDS) }, body: '' }),
  );
  await submitButton(page).click();
  const alert = page.locator('.checkout-notice[role="alert"]');
  await alert.waitFor({ timeout: STEP_TIMEOUT_MS });
  const alertText = await alert.innerText();
  if (!digitsOf(alertText).includes(String(THROTTLE_SECONDS)))
    fail(`${name('throttled')}: '${alertText}' does not name the ${THROTTLE_SECONDS} s wait`);
  if (!alertText.includes(t['checkout.throttledFor'].split('{seconds}')[0].trim()))
    fail(`${name('throttled')}: '${alertText}' is not the localized throttled notice`);
  note(
    `throttled: a relayed 429 with Retry-After ${THROTTLE_SECONDS} shows the localized notice naming the wait and keeps the buyer on the form`,
  );
  await frame(page, '.checkout-notice[role="alert"]', 'center');
  await shoot(page, store, name('throttled'), name('throttled'));
  await page.unroute(ORDERS);

  // The spent token resets the widget; the next submit takes the new one, once the frame is in view again.
  await frame(page, 'iframe.turnstile-frame', 'center');
  await waitForToken(page, name('success'), first);
  await frame(page, '#cod-form button[type="submit"]', 'end');
  await waitSubmittable(page);
  await submitButton(page).click();
  await page.waitForURL(/\/success$/, { timeout: STEP_TIMEOUT_MS });
  await page.getByTestId('order-number').waitFor({ timeout: STEP_TIMEOUT_MS });
  const success = await page.evaluate(() => document.body.innerText);
  if (!success.includes(t['success.title'])) fail(`${name('success')}: no '${t['success.title']}'`);
  const numberLine = await page.getByTestId('order-number').innerText();
  if (!ORDER_NUMBER.test(digitsOf(numberLine))) fail(`${name('success')}: '${numberLine}' carries no order number`);
  const sent = orderRequests.filter((draft) => draft !== null);
  if (
    sent.length !== 2 ||
    sent.some((draft) => typeof draft.turnstileToken !== 'string' || draft.turnstileToken === '')
  )
    fail(`${name('success')}: the two submits did not each carry a Turnstile token`);
  const cartAfter = await page.evaluate(() => window.localStorage.getItem('cod.cart.v1') ?? '');
  if (cartAfter.includes('variantId')) fail(`${name('success')}: the ordered line is still in the cart`);
  note(
    'submit: each of the two submits (the throttled one and the placed one) carried a Turnstile token of its own; the second opened /success with an order number and emptied the cart',
  );
  await shoot(page, store, name('success'), name('success'));
}

/** The challenge host's own page for the store, and its refusals of any other parent. */
async function challengeScreen(page, store, name) {
  const base = `http://${facts.challengeHost}:${port}/`;
  const parent = encodeURIComponent(`http://${store.host}:${port}`);
  for (const bad of [encodeURIComponent('http://unknown-store.localhost:' + port), 'not-an-origin']) {
    // The page streams, so a refused parent has its 200 status sent before the not-found content: what counts is that no widget renders.
    await page.goto(`${base}?parent=${bad}`, { waitUntil: 'load', timeout: STEP_TIMEOUT_MS });
    await page.waitForTimeout(3000);
    const widgets = await page.locator('iframe').count();
    if (widgets !== 0) fail(`${name('challenge-page')}: a parent of ${bad} rendered a widget`);
    note('challenge page: a parent that is no store, or no origin, renders no widget');
  }
  const response = await page.goto(`${base}?parent=${parent}`, { waitUntil: 'load', timeout: STEP_TIMEOUT_MS });
  if (response?.status() !== 200) fail(`${name('challenge-page')}: the challenge page answered ${response?.status()}`);
  const widgetUp = async () => {
    const deadline = Date.now() + TOKEN_WAIT_MS;
    while (Date.now() < deadline) {
      if (page.frames().some((f) => f.url().includes('challenges.cloudflare.com'))) return;
      await page.waitForTimeout(250);
    }
    fail(`${name('challenge-page')}: the widget did not render (is challenges.cloudflare.com reachable?)`);
  };
  await widgetUp();
  note("challenge page: a store parent renders Cloudflare's widget");
  await page.waitForTimeout(4000);
  const path = join(outDir, `${name('challenge-page')}.png`);
  await settle(page);
  await page.screenshot({ path });
  const size = statSync(path).size;
  if (size > MAX_BYTES) fail(`${path} is ${size} bytes, over ${MAX_BYTES}`);
  console.log(`shot ${name('challenge-page')}.png ${size}`);
}

mkdirSync(outDir, { recursive: true });
const browser = await chromium.launch();
try {
  for (const store of facts.stores) {
    await stubAnswersForStore(store);
    for (const vp of Object.keys(VIEWPORTS)) {
      const context = await browser.newContext({ ...VIEWPORTS[vp], reducedMotion: 'reduce' });
      const page = await context.newPage();
      const name = (screen) => `${store.key}-${screen}-${vp}`;
      try {
        await checkoutScreens(page, store, name);
        await challengeScreen(page, store, name);
      } finally {
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
}

// Browser helpers of the P3.S4 evidence screens (from P3.S4b on; P3.S4a-screens.mjs carries the same inline): the
// checks every screen gets, the shot itself, and the checkout steps of a store (cart, form, Turnstile token).
//
//   const kit = browserKit({ port, outDir, facts });
//
// `facts` is the stores.json lib/p3-s4-catalog.sh writes (stores with their ids, buyer, challenge host, the stub's
// control URL). Every failed check throws; each passed check is written to stderr once per kind, each PNG to stdout.
/* global process, console, URL, document, window, requestAnimationFrame, fetch */
import { readFileSync, statSync } from 'node:fs';
import { createRequire } from 'node:module';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const root = fileURLToPath(new URL('../../..', import.meta.url));
export const { chromium } = createRequire(join(root, 'apps/storefront/package.json'))('playwright-core');

export const MAX_BYTES = 300 * 1024;
export const STEP_TIMEOUT_MS = 30_000;
export const TOKEN_WAIT_MS = 45_000;
export const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: { width: 375, height: 812 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
/** The reference product's name (ADR 0007) and the frameworks' names: none may show on a buyer's screen. */
const BANNED_NAMES = /tassyir|tassya|vendure|next\.js/i;
/** A catalogue key shown as text means a missing translation. */
const RAW_MESSAGE_KEY = /\b(checkout|cart|success|product|notFound|money)\.[a-z][A-Za-z]+(\.[a-z][A-Za-z_]+)?\b/;
/** A snowflake id shown as text means a raw id leaked into the page. */
const RAW_ID = /\b[1-9][0-9]{15,18}\b/;

/** @returns {never} */
export function fail(message) {
  throw new Error(message);
}

/** The storefront message catalogue of `locale`. */
export const catalogue = (locale) =>
  JSON.parse(readFileSync(join(root, `packages/shared/src/storefront/i18n/${locale}.json`), 'utf8'));

/** The whole units of a shown amount: every digit, Arabic-Indic ones read as Latin. */
export function digitsOf(text) {
  return [...text]
    .map((char) => {
      const arabic = '٠١٢٣٤٥٦٧٨٩'.indexOf(char);
      return arabic >= 0 ? String(arabic) : char;
    })
    .filter((char) => /\d/.test(char))
    .join('');
}

/** Scrolls `selector` to the top (or `block`) of the viewport, so the shot frames it. */
export async function frame(page, selector, block = 'start') {
  await page
    .locator(selector)
    .first()
    .evaluate((el, where) => el.scrollIntoView({ block: where }), block);
}

export const submitButton = (page) => page.locator('#cod-form button[type="submit"]');

/** The kit of one screens run: `port` of the storefront, `outDir` of the PNGs, `facts` of the stores. */
export function browserKit({ port, outDir, facts }) {
  const passed = new Set();
  const note = (line) => {
    if (!passed.has(line)) {
      passed.add(line);
      console.error(line);
    }
  };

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
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))));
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

  async function shoot(page, store, file) {
    await settle(page);
    await commonChecks(page, store, file);
    const path = join(outDir, `${file}.png`);
    await page.screenshot({ path });
    const size = statSync(path).size;
    if (size > MAX_BYTES) fail(`${path} is ${size} bytes, over ${MAX_BYTES}`);
    console.log(`shot ${file}.png ${size}`);
  }

  async function open(page, store, path) {
    const url = `http://${store.host}:${port}${path}`;
    const response = await page.goto(url, { waitUntil: 'load', timeout: STEP_TIMEOUT_MS });
    if (response?.status() !== 200) fail(`${store.key}: ${url} answered ${response?.status()}`);
  }

  async function waitSubmittable(page) {
    await page.locator('#cod-form button[type="submit"]:not([disabled])').waitFor({ timeout: STEP_TIMEOUT_MS });
  }

  /** Name, phone, Algiers and a commune with a desk, and the address. */
  async function fillBuyer(page, store) {
    const desk = catalogue(store.locale)['checkout.deskAvailable'];
    await page.fill('#cod-form input[name="name"]', facts.buyer.name);
    await page.fill('#cod-form input[name="phone"]', facts.buyer.phone);
    await page.locator('#cod-form select[name="wilaya"]:not([disabled])').selectOption(facts.algiers);
    const communes = page.locator('#cod-form select[name="commune"]:not([disabled])');
    await communes.waitFor({ timeout: STEP_TIMEOUT_MS });
    const option = await communes.evaluate((select, label) => {
      const found = [...select.options].find((o) => o.text.includes(label));
      return found ? found.value : null;
    }, desk);
    if (option === null) fail(`${store.key}: Algiers has no commune labelled '${desk}'`);
    await communes.selectOption(option);
    const address = page.locator('#cod-form input[name="address"]');
    if ((await address.count()) === 1) await address.fill('Rue de test 1');
  }

  /** The cart of the store's product, one piece, then the checkout filled with the buyer. */
  async function fillCheckout(page, store) {
    await open(page, store, `/product/${encodeURIComponent(store.productSlug)}`);
    await page.locator('.variant-picker').waitFor({ timeout: STEP_TIMEOUT_MS });
    await page.locator('.variant-picker button.button:not(.buy-now)').click();
    const stored = await page.evaluate(() => window.localStorage.getItem('cod.cart.v1'));
    if (!stored || !stored.includes('variantId')) fail(`${store.key}: add to cart stored nothing`);
    await open(page, store, '/checkout');
    await page.locator('#cod-form').waitFor({ timeout: STEP_TIMEOUT_MS });
    await fillBuyer(page, store);
    await waitSubmittable(page);
  }

  /** Records every token message the challenge frame posts to the checkout page: the token's length. */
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

  /** Scrolls the challenge frame into view (Cloudflare renders it only then) and waits for its token. */
  async function waitForToken(page, label) {
    await frame(page, 'iframe.turnstile-frame', 'center');
    await page
      .waitForFunction(() => window.__tokenLengths.some((l) => l > 0), null, { timeout: TOKEN_WAIT_MS })
      .catch(() => fail(`${label}: the challenge frame handed no token within ${TOKEN_WAIT_MS} ms`));
  }

  /** Tells the stub what a genuine token of this store reports (hostname of the challenge page, the flow, the store). */
  async function stubAnswersForStore(store) {
    const answer = { success: true, hostname: facts.challengeHost, action: facts.action, cdata: store.storeId };
    const response = await fetch(`${facts.stubUrl}/__answer`, {
      method: 'POST',
      body: JSON.stringify({ ...answer, 'error-codes': [] }),
    });
    if (!response.ok) fail(`the stub refused its answer for ${store.key}`);
  }

  /** Submits the filled form once a token is there; answers the relay's status for the order. */
  async function submit(page, label) {
    await waitForToken(page, label);
    await frame(page, '#cod-form button[type="submit"]', 'end');
    await waitSubmittable(page);
    const answer = page.waitForResponse(
      (r) => r.request().method() === 'POST' && r.url().endsWith('/api/store/orders'),
      { timeout: STEP_TIMEOUT_MS },
    );
    await submitButton(page).click();
    const status = (await answer).status();
    await page.waitForURL(/\/success$/, { timeout: STEP_TIMEOUT_MS });
    return status;
  }

  return { note, settle, shoot, open, fillCheckout, recordTokens, waitForToken, stubAnswersForStore, submit };
}

/** Runs `screens(page, store, name)` for every store and viewport, each in its own browser context. */
export async function forEveryStoreAndViewport(facts, kit, screens) {
  const browser = await chromium.launch();
  try {
    for (const store of facts.stores) {
      await kit.stubAnswersForStore(store);
      for (const vp of Object.keys(VIEWPORTS)) {
        const context = await browser.newContext({ ...VIEWPORTS[vp], reducedMotion: 'reduce' });
        const page = await context.newPage();
        try {
          await screens(page, store, (screen) => `${store.key}-${screen}-${vp}`);
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
}

/** The stores.json the catalogue step wrote. */
export const factsFromEnv = () =>
  JSON.parse(readFileSync(process.env.EV_STORES_JSON ?? fail('EV_STORES_JSON must be set'), 'utf8'));

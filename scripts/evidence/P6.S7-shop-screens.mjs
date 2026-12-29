/* global process, console, document, window, localStorage */
import { readFileSync } from 'node:fs';
import { withOneCushionMore } from './lib/demo-pack.mjs';
import { catalogue, chromium, digitsOf, fail, frame, STEP_TIMEOUT_MS, submitButton } from './lib/p3-s4-browser.mjs';
import { shopKit } from './lib/shop-shots.mjs';

const [api, port, outDir, factsFile, vp, group] = process.argv.slice(2);
const store = JSON.parse(readFileSync(factsFile, 'utf8'));
const texts = catalogue(store.locale);
const { inShop, shopShot, until, urlOf } = shopKit({ port, outDir });
const CART_KEY = 'cod.cart.v1';
const ALGIERS = '16';
const ADD = '.variant-picker button.button:not(.buy-now)';
const BUYER = { name: 'Amina Buyer', phone: '0555123456', address: 'Rue de test 1' };

const shot = (page, name) => shopShot(page, store, `shop-${name}-${store.key}-${vp}`);
const goTo = (page, path) => page.goto(urlOf(store, path), { waitUntil: 'load', timeout: STEP_TIMEOUT_MS });
const dressOf = (page) => page.locator('.variant-picker .pack-position').first();
const cushionOf = (page) => page.locator('.variant-picker .pack-position').nth(1);
const choice = (position, index) => position.locator('.pack-choice').nth(index);
const oneMore = (position, index) => position.locator('.pack-step').nth(index * 2 + 1);
const oneFewer = (position, index) => position.locator('.pack-step').nth(index * 2);

const hydrated = (page, selector) =>
  page.waitForFunction(
    (target) => {
      const element = document.querySelector(target);
      return element !== null && Object.keys(element).some((key) => key.startsWith('__reactProps'));
    },
    selector,
    { timeout: STEP_TIMEOUT_MS },
  );

const progress = (page, digits) =>
  page
    .locator('.variant-picker .pack-progress')
    .filter({ hasText: progressText(digits) })
    .waitFor({ timeout: STEP_TIMEOUT_MS });

function progressText([chosen, total]) {
  const message = chosen === total ? texts['pack.allChosen'] : texts['pack.chosen'];
  const text = typeof message === 'string' ? message : message[chosen === '1' ? 'one' : 'other'];
  return text.replaceAll('{chosen}', chosen).replaceAll('{total}', total);
}

async function openPack(page, ready = async () => true) {
  const asWasSeeded = async () => {
    if ((await page.locator('.variant-picker .pack-position').count()) !== 2) return false;
    if (digitsOf(await page.locator('.variant-picker .pack-progress').innerText()) !== '02') return false;
    return ready();
  };
  await until(page, urlOf(store, `/product/${encodeURIComponent(store.pack.slug)}`), asWasSeeded, `${store.key} pack`);
  await hydrated(page, ADD);
}

async function chooseAll(page, cushionIndex) {
  await choice(dressOf(page), 0).click();
  await choice(cushionOf(page), cushionIndex).click();
  await progress(page, '22');
}

async function untouched(page) {
  await openPack(page);
  if ((await page.locator('.pack-choice[aria-pressed="true"]').count()) > 0) fail('a colour is chosen for the buyer');
  await frame(page, '.variant-picker .pack');
  await shot(page, 'picker-untouched');
}

async function twoUnitsSplit(page) {
  await openPack(page);
  await chooseAll(page, 0);
  await oneFewer(cushionOf(page), 0).click();
  await progress(page, '12');
  await oneMore(cushionOf(page), 1).click();
  await progress(page, '22');
  if ((await cushionOf(page).locator('.pack-choice[aria-pressed="true"]').count()) !== 2) fail('not two colours');
  await frame(page, '.variant-picker .pack');
  await shot(page, 'two-units-split');
}

async function missingChoice(page) {
  await openPack(page);
  await choice(dressOf(page), 0).click();
  await page.locator(ADD).press('Enter');
  const missing = page.locator('.variant-picker .pack-missing');
  await missing.waitFor({ timeout: STEP_TIMEOUT_MS });
  if (!(await missing.innerText()).includes(store.cushion.title)) fail('the missing product is not named');
  await frame(page, '.variant-picker .pack-missing', 'center');
  await shot(page, 'missing-choice');
}

async function fillForm(page) {
  await hydrated(page, '#cod-form');
  await page.fill('#cod-form input[name="name"]', BUYER.name);
  await page.fill('#cod-form input[name="phone"]', BUYER.phone);
  await page.locator('#cod-form select[name="wilaya"]:not([disabled])').selectOption(ALGIERS);
  const communes = page.locator('#cod-form select[name="commune"]:not([disabled])');
  await communes.waitFor({ timeout: STEP_TIMEOUT_MS });
  const value = await communes.evaluate(
    (select, label) => [...select.options].find((option) => option.text.includes(label))?.value,
    texts['checkout.deskAvailable'],
  );
  if (!value) fail('Algiers has no commune with a desk');
  await communes.selectOption(value);
  const address = page.locator('#cod-form input[name="address"]');
  if ((await address.count()) === 1) await address.fill(BUYER.address);
  await page.locator('[data-testid="summary-total"]').first().waitFor({ timeout: STEP_TIMEOUT_MS });
}

const isInOneScreen = (page, noticeId) =>
  page.evaluate((id) => {
    const shown = [document.getElementById(id), document.querySelector('#cod-form button[type="submit"]')];
    return shown.every((element) => {
      const { top, bottom } = element.getBoundingClientRect();
      return top >= 0 && bottom <= window.innerHeight;
    });
  }, noticeId);

async function packChanged(page) {
  await openPack(page);
  await chooseAll(page, 0);
  await fillForm(page);
  await withOneCushionMore(api, store, async () => {
    await page.locator('.variant-picker > .quantity button').last().click();
    await page.locator('.variant-picker .pack [role="alert"]').waitFor({ timeout: STEP_TIMEOUT_MS });
    await progress(page, '23');
    await oneMore(cushionOf(page), 1).click();
    await progress(page, '33');
    const told = page.locator('#cod-form button[type="submit"][aria-describedby]');
    await told.waitFor({ timeout: STEP_TIMEOUT_MS });
    const noticeId = await told.getAttribute('aria-describedby');
    const notice = await page.locator(`[id="${noticeId}"]`).innerText();
    if (notice !== texts['pack.changed']) fail(`the notice by the button says "${notice}"`);
    await submitButton(page).evaluate((button) => button.scrollIntoView({ block: 'center' }));
    if (!(await isInOneScreen(page, noticeId))) fail('the notice and the order button are not in one screen');
    await shot(page, 'pack-changed');
  });
}

const cartLines = (page) => page.evaluate((key) => JSON.parse(localStorage.getItem(key) ?? '[]').length, CART_KEY);

async function cartThenSummary(page) {
  for (const colour of [0, 1]) {
    await openPack(page);
    await chooseAll(page, colour);
    await page.locator(ADD).click();
    if ((await cartLines(page)) !== colour + 1) fail(`the cart holds ${await cartLines(page)} lines`);
  }
  await goTo(page, '/cart');
  await page.locator('.cart-page > a.button:not([aria-disabled])').waitFor({ timeout: STEP_TIMEOUT_MS });
  if ((await page.locator('.cart-line .packed').count()) !== 2) fail('the cart does not show two packs');
  await shot(page, 'cart-two-colours');
  await goTo(page, '/checkout');
  await fillForm(page);
  await frame(page, '.order-summary');
  await shot(page, 'checkout-summary');
}

async function cartAsksAgain(page) {
  await goTo(page, '/');
  const old = [{ variantId: store.pack.variants[0].id, quantity: 1 }];
  await page.evaluate(([key, lines]) => localStorage.setItem(key, JSON.stringify(lines)), [CART_KEY, old]);
  await goTo(page, '/cart');
  await page.locator('.cart-line.is-to-choose .pack-choice').first().waitFor({ timeout: STEP_TIMEOUT_MS });
  await shot(page, 'cart-asks-again');
}

async function soldOutChoice(page) {
  const sold = choice(dressOf(page), 1);
  await openPack(page, async () => (await sold.locator('.option-sold-out').count()) === 1);
  if ((await sold.getAttribute('aria-disabled')) !== 'true') fail('a sold-out colour can be chosen');
  await frame(page, '.variant-picker .pack');
  await shot(page, 'sold-out-choice');
}

const isClosed = (button) => button.evaluate((element) => element.disabled);

async function packSoldOut(page) {
  const badge = page.locator('.variant-picker .sold-out-badge');
  await openPack(page, async () => (await badge.count()) === 1);
  if ((await badge.innerText()) !== texts['product.soldOut']) fail(`the badge says "${await badge.innerText()}"`);
  for (const key of ['product.addToCart', 'checkout.buyNow']) {
    const button = page.locator('.variant-picker').getByRole('button', { name: texts[key], exact: true });
    if (!(await isClosed(button))) fail(`"${texts[key]}" is open for a sold-out pack`);
  }
  await frame(page, '.variant-picker .pack', 'center');
  await shot(page, 'pack-sold-out');
}

async function packCardSoldOut(page) {
  const badge = page.locator(`li.product-card[data-product-id="${store.pack.id}"] .sold-out-badge`);
  await until(page, urlOf(store, '/products'), async () => (await badge.count()) === 1, `${store.key} pack card`);
  if ((await badge.innerText()) !== texts['product.soldOut']) fail(`the card says "${await badge.innerText()}"`);
  await badge.evaluate((element) => element.scrollIntoView({ block: 'center' }));
  await shot(page, 'pack-card-sold-out');
}

const GROUPS = {
  open: [untouched, twoUnitsSplit, missingChoice, packChanged, cartThenSummary, cartAsksAgain],
  one: [twoUnitsSplit],
  'sold-out': [soldOutChoice],
  'pack-sold-out': [packSoldOut, packCardSoldOut],
};

const browser = await chromium.launch();
let failed = false;
for (const walk of GROUPS[group]) {
  try {
    await inShop(browser, vp, walk);
  } catch (error) {
    failed = true;
    const said = error.message.split('\n').slice(0, 4).join(' ');
    console.error(`EVIDENCE FINDING: shop ${store.key}-${vp} ${walk.name}: ${said}`);
  }
}
await browser.close();
if (failed) process.exit(1);

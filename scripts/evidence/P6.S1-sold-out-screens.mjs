/* global process, console, window, document, localStorage */
import { readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { byTestId, chromium, poCatalogue, shoot, signedIn, visible } from './lib/dashboard-shots.mjs';
import { catalogue, fail, MAX_BYTES, STEP_TIMEOUT_MS } from './lib/p3-s4-browser.mjs';

const [dashboard, port, outDir, factsFile, mode] = process.argv.slice(2);
const facts = JSON.parse(readFileSync(factsFile, 'utf8'));
const PHONE = { width: 390, height: 844 };
const SHOP_VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};
const PROJECTION_WAIT_MS = 120_000;
const RETRY_MS = 4000;
const BADGE = 'catalog-sold-out-badge';

async function dashboardShots(browser, lang, vp) {
  const t = poCatalogue(lang, ['catalog']);
  const [{ sizes, stopped, past }] = facts.stores;
  const { storeId, channelToken } = facts.dashboard;
  const { page } = await signedIn(browser, { base: dashboard, lang, vp, email: facts.owner, channelToken });
  if (vp === 'mobile') await page.setViewportSize(PHONE);
  const name = (screen) => `dashboard-${screen}-${lang}-${vp}`;
  const row = (product) => page.locator(`[data-testid="catalog-product-row"][data-product-id="${product.id}"]`);
  const openStore = (path) => page.goto(`${dashboard}/stores/${storeId}/${path}`, { waitUntil: 'networkidle' });

  await openStore('products');
  await row(stopped).locator(`[data-testid="${BADGE}"]`).first().waitFor();
  await shoot(page, name('list'), lang, { outDir });

  await visible(page.getByRole('tab', { name: t('catalog.tab-sold-out'), exact: true })).click();
  await byTestId(page, 'catalog-sold-out-orders').waitFor();
  await row(sizes).waitFor({ state: 'detached' });
  await row(past).waitFor();
  await shoot(page, name('sold-out-tab'), lang, { outDir });

  await openStore(`products/${sizes.id}`);
  const sizeBadge = byTestId(page, 'catalog-product-editor').locator(`[data-testid="${BADGE}"]`);
  await sizeBadge.first().waitFor();
  if ((await sizeBadge.count()) !== 1) fail(`${name('one-size-out')}: ${await sizeBadge.count()} sizes marked`);
  await sizeBadge.evaluate((el) => el.scrollIntoView({ block: 'center', inline: 'nearest' }));
  await shoot(page, name('one-size-out'), lang, { outDir, whole: false });

  await openStore(`products/${stopped.id}`);
  const locked = page.locator('[role="switch"][aria-disabled="true"]');
  await locked.waitFor();
  await page.getByText(t('catalog.editor-counted-from-stock'), { exact: true }).waitFor();
  await locked.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shoot(page, name('locked-switch'), lang, { outDir, whole: false });
}

const MESSAGES = {
  nothing: { store: facts.nothingSoldOut, tone: 'info', id: 'catalog.orders-nothing-changed' },
  changed: { store: facts.dashboard, tone: 'success', id: 'catalog.orders-stopped-done' },
};

async function messageShot(browser, kind, lang, vp) {
  const { store, tone, id } = MESSAGES[kind];
  const t = poCatalogue(lang, ['catalog']);
  const { channelToken, storeId } = store;
  const { page } = await signedIn(browser, { base: dashboard, lang, vp, email: facts.owner, channelToken });
  if (vp === 'mobile') await page.setViewportSize(PHONE);
  await page.goto(`${dashboard}/stores/${storeId}/products`, { waitUntil: 'networkidle' });
  await visible(page.getByRole('tab', { name: t('catalog.tab-sold-out'), exact: true })).click();
  const bar = byTestId(page, 'catalog-sold-out-orders');
  await bar.getByRole('button', { name: t('catalog.stop-orders'), exact: true }).click();
  const message = page.locator(`[aria-live="polite"] [data-sonner-toast][data-type="${tone}"][data-mounted="true"]`);
  await message.waitFor();
  await message.hover();
  const told = await message.innerText();
  const name = `dashboard-orders-${kind}-${lang}-${vp}`;
  if (!told.includes(t(id).split('{')[0].trim()) || told.includes('{')) fail(`${name}: the message says "${told}"`);
  await shoot(page, name, lang, { outDir, whole: false });
  if (!(await message.isVisible())) fail(`${name}: the message left before the shot`);
}

async function until(page, url, ready, label) {
  const deadline = Date.now() + PROJECTION_WAIT_MS;
  for (;;) {
    await page.goto(url, { waitUntil: 'load', timeout: STEP_TIMEOUT_MS });
    await page.locator('.locale-root').waitFor({ state: 'visible', timeout: STEP_TIMEOUT_MS });
    if (await ready()) return;
    if (Date.now() > deadline) fail(`${label}: ${url} never showed the expected state`);
    await page.waitForTimeout(RETRY_MS);
  }
}

async function shopShot(page, store, file) {
  const seen = await page.evaluate(() => {
    const root = document.querySelector('.locale-root');
    return {
      lang: root?.getAttribute('lang'),
      dir: root?.getAttribute('dir'),
      text: document.body.innerText,
      overflow: document.documentElement.scrollWidth - window.innerWidth,
    };
  });
  const dir = store.locale === 'ar' ? 'rtl' : 'ltr';
  if (seen.lang !== store.locale || seen.dir !== dir) fail(`${file}: locale root is ${seen.lang} ${seen.dir}`);
  if (/tassyir|tassya|vendure|next\.js/i.test(seen.text)) fail(`${file}: a third-party name is on the page`);
  if (/\b(product|products)\.[a-z][A-Za-z]+\b/.test(seen.text)) fail(`${file}: a raw message key is on the page`);
  if (seen.overflow > 1) fail(`${file}: the page scrolls sideways by ${seen.overflow}px`);
  if (!(await page.locator('.locale-root').isVisible())) fail(`${file}: the page is not shown yet`);
  const path = join(outDir, `${file}.png`);
  await page.screenshot({ path });
  const { size } = statSync(path);
  if (size > MAX_BYTES) fail(`${file}: ${size} bytes, over ${MAX_BYTES}`);
  console.log(`shot ${file}.png ${size}`);
}

const urlOf = (store, path) => `http://${store.host}:${port}${path}`;
const addButton = (page) => page.locator('.variant-picker button.button:not(.buy-now)');

const noticeOf = (page) => page.locator('#cod-form[role="alert"]');

async function buyerIsTold(page, store, { notice, reason, file }) {
  await notice.waitFor({ timeout: STEP_TIMEOUT_MS });
  const told = await notice.innerText();
  if (!told.includes(catalogue(store.locale)[`checkout.lineProblem.${reason}`]))
    fail(`${file}: the buyer is not told the line is ${reason}`);
  if (/[\d٠-٩]/.test(told)) fail(`${file}: the notice shows a number`);
  await notice.evaluate((el) => el.scrollIntoView({ block: 'center' }));
  await shopShot(page, store, file);
}

async function productShot(page, store, product, { orderable, file, choose }) {
  const soldOut = catalogue(store.locale)['product.soldOut'];
  const badge = page.locator('.variant-picker p.sold-out-badge');
  const shown = async () => {
    if (choose) await choose(page, soldOut);
    return (await badge.count()) === 1 && (await addButton(page).isEnabled()) === orderable;
  };
  await until(page, urlOf(store, `/product/${encodeURIComponent(product.slug)}`), shown, file);
  if (orderable) await page.locator('form#cod-form').waitFor({ timeout: STEP_TIMEOUT_MS });
  else await buyerIsTold(page, store, { notice: noticeOf(page), reason: 'sold-out', file: `${file}-told` });
  await page.locator('.product-info h1').evaluate((el) => el.scrollIntoView({ block: 'start' }));
  await shopShot(page, store, file);
}

const chooseMiddle = (store) => async (page, soldOut) => {
  const options = page.locator('.variant-picker .option-group button');
  const marked = options.filter({ has: page.locator('.option-sold-out') });
  if ((await marked.count()) !== 1 || !(await marked.textContent()).includes(soldOut)) return;
  if (!(await marked.textContent()).includes(store.middle)) fail(`${store.key}: the wrong size is marked sold out`);
  if (!(await addButton(page).isEnabled()) && (await marked.getAttribute('aria-pressed')) !== 'true')
    fail(`${store.key}: a size in stock cannot be ordered`);
  await marked.click();
  await page.waitForTimeout(RETRY_MS);
};

const lineOf = (page, product) => page.locator('.cart-line').filter({ hasText: product.title });
const increase = (scope) => scope.locator('.quantity button').last();

async function chooseTwoLarge(page, store) {
  await page.locator('.variant-picker .option-group button').filter({ hasText: store.large }).click();
  await increase(page.locator('.variant-picker')).click();
}

async function tooFewShot(page, store, file) {
  const chosen = async () => {
    await chooseTwoLarge(page, store);
    await increase(page.locator('.variant-picker')).click();
    await page.waitForTimeout(RETRY_MS);
    return noticeOf(page).isVisible();
  };
  await until(page, urlOf(store, `/product/${encodeURIComponent(store.sizes.slug)}`), chosen, file);
  await buyerIsTold(page, store, { notice: noticeOf(page), reason: 'too-few-left', file });
}

async function addToCart(page, store, product, { lines, choose }) {
  const added = async () => {
    if (choose) await choose(page, store);
    await addButton(page).click();
    await page.waitForTimeout(RETRY_MS);
    return page.evaluate((n) => JSON.parse(localStorage.getItem('cod.cart.v1') ?? '[]').length === n, lines);
  };
  await until(page, urlOf(store, `/product/${encodeURIComponent(product.slug)}`), added, `${store.key} cart`);
}

async function pressedShot(page, store, file) {
  const line = lineOf(page, store.sizes).locator('.cart-line-info');
  await page.locator('.cart-page > a.button[aria-disabled="true"]').focus();
  await page.keyboard.press('Enter');
  await page.waitForFunction(
    (element) =>
      new Promise((resolve) => {
        const from = window.scrollY;
        const isSettled = () => document.activeElement === element && window.scrollY === from;
        window.requestAnimationFrame(() => window.requestAnimationFrame(() => resolve(isSettled())));
      }),
    await line.elementHandle(),
    { timeout: STEP_TIMEOUT_MS },
  );
  if (!page.url().endsWith('/cart')) fail(`${file}: a refused cart led on to ${page.url()}`);
  await shopShot(page, store, file);
}

async function cartShot(page, store, file) {
  await addToCart(page, store, store.plain, { lines: 1 });
  await addToCart(page, store, store.sizes, { lines: 2, choose: chooseTwoLarge });
  await page.goto(urlOf(store, '/cart'), { waitUntil: 'load', timeout: STEP_TIMEOUT_MS });
  await increase(lineOf(page, store.sizes)).click();
  const notice = lineOf(page, store.sizes).locator('.checkout-notice');
  await buyerIsTold(page, store, { notice, reason: 'too-few-left', file });
  if ((await lineOf(page, store.plain).locator('.checkout-notice').count()) !== 0)
    fail(`${file}: a good line is refused`);
  await pressedShot(page, store, `${file}-pressed`);
}

async function listShot(page, store, shown, file) {
  const card = (product) => page.locator('li.product-card').filter({ hasText: product.title });
  const ready = async () => {
    for (const key of ['sizes', 'stopped', 'past', 'plain']) {
      if ((await card(store[key]).count()) !== (shown.includes(key) ? 1 : 0)) return false;
    }
    return true;
  };
  await until(page, urlOf(store, '/products'), ready, file);
  await shopShot(page, store, file);
}

async function inShop(browser, vp, work) {
  const context = await browser.newContext({ ...SHOP_VIEWPORTS[vp], reducedMotion: 'reduce' });
  try {
    await work(await context.newPage());
  } finally {
    await context.close();
  }
}

async function storeShots(browser, store, vp) {
  await inShop(browser, vp, async (page) => {
    const name = (screen) => `store-${screen}-${store.key}-${vp}`;
    const choose = chooseMiddle(store);
    await productShot(page, store, store.sizes, { orderable: false, file: name('one-size-out'), choose });
    await productShot(page, store, store.stopped, { orderable: false, file: name('orders-stopped') });
    await productShot(page, store, store.past, { orderable: true, file: name('orders-open') });
    await tooFewShot(page, store, name('too-few-left'));
    await cartShot(page, store, name('cart-one-refused'));
    if (store.key === 'en') await listShot(page, store, ['sizes', 'stopped', 'past', 'plain'], name('list-kept'));
  });
}

const browser = await chromium.launch();
try {
  const [kind, lang, vp] = mode.split('-');
  if (kind === 'dashboard') await dashboardShots(browser, lang, vp);
  if (kind in MESSAGES) await messageShot(browser, kind, lang, vp);
  for (const view of vp === undefined ? Object.keys(SHOP_VIEWPORTS) : []) {
    if (kind === 'stores') for (const store of facts.stores) await storeShots(browser, store, view);
    if (kind === 'hidden') {
      const store = facts.stores.find(({ key }) => key === 'en');
      await inShop(browser, view, (page) => listShot(page, store, ['sizes', 'plain'], `store-list-hidden-en-${view}`));
    }
  }
} finally {
  await browser.close();
}

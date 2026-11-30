// Browser part of scripts/evidence/design.sh: the storefront and the merchant dashboard as DESIGN.md styles them.
//
//   node design-screens.mjs <storefront-port> <api-port> <out-dir>
//
// Storefront, per store (ar RTL, en and fr LTR) and viewport (desktop 1280, mobile 375): empty cart, home, products,
// empty search, product and its COD form, cart, checkout with every required-field error, checkout filled and its
// summary (ar, en), success, 404.
// Dashboard (the Arabic store's owner), per viewport, colour scheme and display language (ar, en): login (and the
// Arabic login, signed out after choosing Arabic), the phone's sidebar drawer, Team and Settings also whole, home,
// products, collections, offers, delivery pricing, team, settings. Every storefront shot gets the evidence kit's checks
// (direction, no raw key or id, no third-party name, no sideways scroll); each PNG name is printed.
// Env: EV_STORES_JSON (lib/p3-s4-catalog.sh), DEMO_OWNER_PASSWORD (read by the session helper, never printed).
/* global process, console */
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loginAsOwner, setDisplayLanguage } from '../../apps/server/tests/browser/dashboard-session.ts';
import {
  browserKit,
  chromium,
  factsFromEnv,
  forEveryStoreAndViewport,
  frame,
  MAX_BYTES,
  VIEWPORTS,
} from './lib/p3-s4-browser.mjs';

const [port, apiPort, outDir] = process.argv.slice(2);
if (!port || !apiPort || !outDir) throw new Error('usage: see the header of this file');

const facts = factsFromEnv();
const kit = browserKit({ port, outDir, facts });
const DASHBOARD = `http://127.0.0.1:${apiPort}/dashboard`;
const OWNER = 'owner@demo.example.test';

/** Blurs every field of the COD form once, so its own validation shows each required-field error. */
async function touchEveryField(page) {
  const fields = page.locator('#cod-form input:not([type="radio"]), #cod-form select');
  for (let i = 0; i < (await fields.count()); i += 1) {
    const field = fields.nth(i);
    if (await field.isEnabled()) {
      await field.focus();
      await field.blur();
    }
  }
}

/** The store's own product, or the first card of its home page (the French store has no evidence product). */
async function productPath(page, store) {
  if (store.productSlug) return `/product/${encodeURIComponent(store.productSlug)}`;
  await kit.open(page, store, '/');
  return page.locator('.product-card a').first().getAttribute('href');
}

async function storefrontScreens(page, store, name) {
  await kit.open(page, store, '/cart');
  await page.locator('.cart-empty, .in-page-checkout').first().waitFor();
  await kit.shoot(page, store, name('cart-empty'));
  await kit.open(page, store, '/');
  await kit.shoot(page, store, name('home'));
  await kit.open(page, store, '/products');
  await kit.shoot(page, store, name('products'));
  await kit.open(page, store, '/search?q=zz');
  await kit.shoot(page, store, name('search-empty'));
  const product = await productPath(page, store);
  await kit.open(page, store, product);
  await page.locator('.variant-picker').waitFor();
  await kit.shoot(page, store, name('product'));
  await frame(page, '.section-in-page-checkout');
  await kit.shoot(page, store, name('product-form'));
  await page.locator('.variant-picker button.button:not(.buy-now)').click();
  await kit.open(page, store, '/cart');
  await page.locator('.cart-line').first().waitFor();
  await kit.shoot(page, store, name('cart'));
  await kit.open(page, store, '/checkout');
  await page.locator('#cod-form').waitFor();
  await touchEveryField(page);
  // Confirm on the incomplete form opens the error summary at its top (#454).
  await page.locator('#cod-form button[type="submit"]').click();
  await page.locator('.error-summary').waitFor();
  await frame(page, '#cod-form');
  await kit.shoot(page, store, name('checkout-errors'));
  if (store.productSlug) {
    await kit.fillCheckout(page, store);
    await frame(page, '#cod-form');
    await kit.shoot(page, store, name('checkout-filled'));
    await frame(page, '.order-summary');
    await kit.shoot(page, store, name('checkout-summary'));
  }
  await kit.open(page, store, '/success');
  await kit.shoot(page, store, name('success'));
  const missing = await page.goto(`http://${store.host}:${port}/no-such-page`);
  if (missing?.status() !== 404) throw new Error(`${store.key}: /no-such-page answered ${missing?.status()}`);
  await kit.shoot(page, store, name('404'));
}

/**
 * The page's height with everything below the fold: the dashboard scrolls an inner container, not the document, so
 * each element counts from its own top (plus a gutter for the container's bottom margin).
 */
const contentHeightOf = (page) =>
  page.evaluate(() =>
    Math.ceil(
      Math.max(
        ...[...globalThis.document.querySelectorAll('*')].map(
          (each) => each.getBoundingClientRect().top + each.scrollHeight,
        ),
      ) + 16,
    ),
  );

/** A whole-page shot: the viewport grows to the content for the shot, at CSS pixels so a phone page stays small. */
async function fullPageShot(page, path) {
  const viewport = page.viewportSize();
  await page.setViewportSize({ width: viewport.width, height: await contentHeightOf(page) });
  await page.screenshot({ path, scale: 'css' });
  await page.setViewportSize(viewport);
}

async function dashboardShot(page, file, fullPage = false) {
  await kit.settle(page);
  const path = join(outDir, `${file}.png`);
  await (fullPage ? fullPageShot(page, path) : page.screenshot({ path }));
  const size = statSync(path).size;
  if (size > MAX_BYTES) throw new Error(`${path} is ${size} bytes, over ${MAX_BYTES}`);
  console.log(`shot ${file}.png ${size}`);
}

/**
 * The merchant screens, at the URLs the sidebar links to: a store-scoped page under `stores/active/` (D82), which the
 * stock sidebar marks active. A `stores/<id>/` URL opens the same page but leaves its entry unmarked.
 */
const DASHBOARD_SCREENS = [
  ['home', 'home'],
  ['products', 'stores/active/products'],
  ['collections', 'stores/active/collections'],
  ['offers', 'stores/active/offers'],
  ['delivery-pricing', 'delivery?tab=pricing'],
  ['team', 'team'],
  ['settings', 'settings'],
];

/** Pages also shot whole, below the fold included. */
const FULL_PAGE_SCREENS = new Set(['team', 'settings']);

/** The phone's sidebar drawer, opened from the top bar. */
async function drawerShot(page, name) {
  await page.goto(`${DASHBOARD}/home`, { waitUntil: 'networkidle' });
  await page.locator('[data-sidebar="trigger"]').first().click();
  await page.locator('[data-sidebar="sidebar"][data-mobile="true"]').waitFor();
  await dashboardShot(page, name);
}

/**
 * The login page in Arabic: signed out (the session token and the session cookie dropped), the display language the
 * session just chose stays in the browser's user settings.
 */
async function arabicLoginShot(page, context, name) {
  await page.evaluate(() => {
    globalThis.localStorage.removeItem('vendure-session-token');
  });
  await context.clearCookies();
  await page.goto(`${DASHBOARD}/login`);
  await page.locator('input[type="password"]').waitFor();
  await dashboardShot(page, name);
}

async function dashboardScreens() {
  const browser = await chromium.launch();
  try {
    for (const vp of Object.keys(VIEWPORTS)) {
      for (const scheme of ['light', 'dark']) {
        for (const lang of ['ar', 'en']) {
          const context = await browser.newContext({ ...VIEWPORTS[vp], colorScheme: scheme, reducedMotion: 'reduce' });
          const page = await context.newPage();
          try {
            await page.goto(`${DASHBOARD}/login`);
            if (lang === 'en') await dashboardShot(page, `dashboard-login-${vp}-${scheme}`);
            await loginAsOwner(page, DASHBOARD, OWNER);
            await setDisplayLanguage(page, lang);
            for (const [label, path] of DASHBOARD_SCREENS) {
              // The plugin routes register after the shell renders, which first shows its not-found page.
              await page.goto(`${DASHBOARD}/${path}`, { waitUntil: 'networkidle' });
              await page.waitForTimeout(3000);
              if (await page.getByText(/Page not found|الصفحة غير موجودة/).count()) {
                console.error(`dashboard /${path}: not found, skipped`);
                continue;
              }
              await dashboardShot(page, `dashboard-${label}-${lang}-${vp}-${scheme}`);
              if (FULL_PAGE_SCREENS.has(label)) {
                await dashboardShot(page, `dashboard-${label}-full-${lang}-${vp}-${scheme}`, true);
              }
            }
            if (vp === 'mobile') await drawerShot(page, `dashboard-drawer-${lang}-${vp}-${scheme}`);
            if (lang === 'ar') await arabicLoginShot(page, context, `dashboard-login-ar-${vp}-${scheme}`);
          } finally {
            await context.close();
          }
        }
      }
    }
  } finally {
    await browser.close();
  }
}

mkdirSync(outDir, { recursive: true });
// DESIGN_SCREENS=dashboard shoots the dashboard only, DESIGN_SCREENS=storefront the storefront only.
if (process.env.DESIGN_SCREENS !== 'dashboard') await forEveryStoreAndViewport(facts, kit, storefrontScreens);
if (process.env.DESIGN_SCREENS !== 'storefront') await dashboardScreens();

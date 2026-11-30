// Browser part of scripts/evidence/design.sh: the storefront and the merchant dashboard as DESIGN.md styles them.
//
//   node design-screens.mjs <storefront-port> <api-port> <out-dir>
//
// Storefront, per store (ar RTL, en LTR) and viewport (desktop 1280, mobile 375): home, product (with the COD form),
// cart with one line, checkout submitted empty (the validation errors), checkout filled. Dashboard (Arabic owner),
// per viewport and colour scheme: login, products, delivery. Every shot gets the evidence kit's checks (direction, no
// raw key or id, no third-party name, no sideways scroll) where it applies; each PNG name is printed.
// Env: EV_STORES_JSON (lib/p3-s4-catalog.sh), DEMO_OWNER_PASSWORD (read by the session helper, never printed).
/* global process, console, document */
import { mkdirSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { loginAsOwner } from '../../apps/server/tests/browser/dashboard-session.ts';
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

async function storefrontScreens(page, store, name) {
  await kit.open(page, store, '/');
  await kit.shoot(page, store, name('home'));
  await kit.open(page, store, `/product/${encodeURIComponent(store.productSlug)}`);
  await page.locator('.variant-picker').waitFor();
  await kit.shoot(page, store, name('product'));
  await page.locator('.variant-picker button.button:not(.buy-now)').click();
  await kit.open(page, store, '/cart');
  await page.locator('.cart-line').first().waitFor();
  await kit.shoot(page, store, name('cart'));
  await kit.open(page, store, '/checkout');
  await page.locator('#cod-form').waitFor();
  await page.locator('#cod-form button[type="submit"]').click({ force: true });
  await frame(page, '#cod-form');
  await kit.shoot(page, store, name('checkout-errors'));
  await kit.fillCheckout(page, store);
  await frame(page, '#cod-form');
  await kit.shoot(page, store, name('checkout-filled'));
}

async function dashboardShot(page, file) {
  await kit.settle(page);
  const path = join(outDir, `${file}.png`);
  await page.screenshot({ path });
  const size = statSync(path).size;
  if (size > MAX_BYTES) throw new Error(`${path} is ${size} bytes, over ${MAX_BYTES}`);
  console.log(`shot ${file}.png ${size}`);
}

async function dashboardScreens() {
  const browser = await chromium.launch();
  try {
    for (const vp of Object.keys(VIEWPORTS)) {
      for (const scheme of ['light', 'dark']) {
        const context = await browser.newContext({ ...VIEWPORTS[vp], colorScheme: scheme, reducedMotion: 'reduce' });
        const page = await context.newPage();
        try {
          await page.goto(`${DASHBOARD}/login`);
          await dashboardShot(page, `dashboard-login-${vp}-${scheme}`);
          await loginAsOwner(page, DASHBOARD, OWNER);
          for (const screen of [`stores/${facts.stores[0].storeId}/products`, 'delivery']) {
            // The plugin routes register after the shell renders, which first shows its not-found page.
            await page.goto(`${DASHBOARD}/${screen}`, { waitUntil: 'networkidle' });
            await page.waitForTimeout(3000);
            if (await page.getByText('Page not found').count()) throw new Error(`dashboard /${screen}: not found`);
            await dashboardShot(page, `dashboard-${screen.split('/').pop()}-${vp}-${scheme}`);
          }
        } finally {
          await context.close();
        }
      }
    }
  } finally {
    await browser.close();
  }
}

mkdirSync(outDir, { recursive: true });
// DESIGN_SCREENS=dashboard shoots the dashboard only.
if (process.env.DESIGN_SCREENS !== 'dashboard') await forEveryStoreAndViewport(facts, kit, storefrontScreens);
await dashboardScreens();

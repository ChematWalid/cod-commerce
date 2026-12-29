/* global console, document, window */
import { statSync } from 'node:fs';
import { join } from 'node:path';
import { fail, MAX_BYTES, STEP_TIMEOUT_MS } from './p3-s4-browser.mjs';

export const PHONE = { width: 390, height: 844 };
export const RETRY_MS = 4000;
const PROJECTION_WAIT_MS = 120_000;
export const SHOP_VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 }, deviceScaleFactor: 1 },
  mobile: { viewport: PHONE, deviceScaleFactor: 2, isMobile: true, hasTouch: true },
};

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

async function inShop(browser, vp, work) {
  const context = await browser.newContext({ ...SHOP_VIEWPORTS[vp], reducedMotion: 'reduce' });
  try {
    await work(await context.newPage());
  } finally {
    await context.close();
  }
}

async function shopShot(outDir, page, store, file) {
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
  if (/\b(product|products|pack|checkout)\.[a-z][A-Za-z]+\b/.test(seen.text))
    fail(`${file}: a raw message key is on the page`);
  if (seen.overflow > 1) fail(`${file}: the page scrolls sideways by ${seen.overflow}px`);
  if (!(await page.locator('.locale-root').isVisible())) fail(`${file}: the page is not shown yet`);
  const path = join(outDir, `${file}.png`);
  await page.screenshot({ path });
  const { size } = statSync(path);
  if (size > MAX_BYTES) fail(`${file}: ${size} bytes, over ${MAX_BYTES}`);
  console.log(`shot ${file}.png ${size}`);
}

export const shopKit = ({ port, outDir }) => ({
  inShop,
  until,
  urlOf: (store, path) => `http://${store.host}:${port}${path}`,
  shopShot: (page, store, file) => shopShot(outDir, page, store, file),
});

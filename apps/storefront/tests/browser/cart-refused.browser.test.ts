import { cartLineKeyOf, formatMessage, STOREFRONT_RELAY_PATHS } from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { cartLineInfoId } from '../../src/cart/constants';
import { ADD_TO_CART, hasFocus, openOrderableProduct, refuseVariant, urlOf } from './cod-form';

const PHONE = { width: 375, height: 812 };
const QUOTE_SETTLE_MS = 15_000;
const CHECKOUT_LINK = '.cart-page > a.button';
const STORES = [
  { host: 'demo.localhost', locale: 'ar' },
  { host: 'demo2.localhost', locale: 'en' },
] as const;

async function cartWithOneLine(page: Page, host: string): Promise<string> {
  await openOrderableProduct(page, host);
  const variantId = (await page.locator('.variant-picker').getAttribute('data-variant-id')) ?? '';
  await page.locator(ADD_TO_CART).click();
  return variantId;
}

const isBelowHeader = (page: Page, selector: string): Promise<boolean> =>
  page.evaluate((target) => {
    const line = document.querySelector(target)?.getBoundingClientRect();
    const header = document.querySelector('.section-header')?.getBoundingClientRect();
    return line !== undefined && line.top >= (header?.bottom ?? 0) && line.bottom <= window.innerHeight;
  }, selector);

describe('a cart with a line that cannot be ordered', () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
  });

  it.each(STORES)('takes the keyboard to the refused line, not to the checkout: $locale', async ({ host, locale }) => {
    const page = await browser.newPage({ viewport: PHONE });
    try {
      const variantId = await cartWithOneLine(page, host);
      await refuseVariant(page, variantId);
      await page.goto(urlOf(host, '/cart'));
      const link = page.locator(`${CHECKOUT_LINK}[aria-disabled="true"]`);
      await link.waitFor({ timeout: QUOTE_SETTLE_MS });
      const line = `[id="${cartLineInfoId(cartLineKeyOf({ variantId }))}"]`;

      await link.focus();
      await page.keyboard.press('Enter');

      await expect.poll(() => hasFocus(page, line)).toBe(true);
      await expect.poll(() => isBelowHeader(page, line)).toBe(true);
      expect(await page.locator(line).textContent()).toContain(formatMessage(locale, 'checkout.lineProblem.sold-out'));
      expect(new URL(page.url()).pathname).toBe('/cart');
    } finally {
      await page.close();
    }
  });

  it('leads on again once the new quote refuses nothing', async () => {
    const page = await browser.newPage({ viewport: PHONE });
    try {
      const [{ host }] = STORES;
      await refuseVariant(page, await cartWithOneLine(page, host));
      await page.goto(urlOf(host, '/cart'));
      await page.locator(`${CHECKOUT_LINK}[aria-disabled="true"]`).waitFor({ timeout: QUOTE_SETTLE_MS });
      await page.unroute(`**${STOREFRONT_RELAY_PATHS.cartQuote}`);

      await page.locator('.cart-line .quantity button').last().click();
      await page.locator(`${CHECKOUT_LINK}:not([aria-disabled])`).waitFor({ timeout: QUOTE_SETTLE_MS });
      await page.locator('.cart-line .checkout-notice').waitFor({ state: 'detached', timeout: QUOTE_SETTLE_MS });
      await page.locator(CHECKOUT_LINK).focus();
      await page.keyboard.press('Enter');

      await page.waitForURL(/\/checkout$/, { timeout: QUOTE_SETTLE_MS });
      expect(new URL(page.url()).pathname).toBe('/checkout');
    } finally {
      await page.close();
    }
  });
});

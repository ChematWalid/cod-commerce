import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { formatMessage, STOREFRONT_RELAY_PATHS } from '@cod/shared';
import { type Browser, chromium, type Page, type Response } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { ADD_TO_CART, BUYER, digitsOf, fillForm, openOrderableProduct, urlOf } from './cod-form';

/** Where the screenshots go (`SCREENSHOT_DIR`): this package's git-ignored `test-results`. */
const SCREENSHOT_DIR = process.env['SCREENSHOT_DIR'] ?? join(__dirname, '../../test-results');

/** The demo seed's Arabic store and its English second store, each with the demo products in its own language. */
const ARABIC_HOST = 'demo.localhost';
const ENGLISH_HOST = 'demo2.localhost';
/** Algiers: a wilaya every store's default fee table prices, home and desk. */
const ALGIERS = '16';
/** A store id that is not the host's: the relay names the store itself and refuses any other. */
const FOREIGN_STORE_ID = '7000000000000000001';
const PHONE_WIDTH = 375;
const PHONE_HEIGHT = 812;
const QUOTE_SETTLE_MS = 15_000;

/** The cart-quote answers the page receives, with the delivery method each one priced. */
interface QuoteSeen {
  readonly stopdesk: boolean | null;
  readonly total: number;
}

/** Records every same-origin cart-quote answer of `page`. */
function recordQuotes(page: Page): QuoteSeen[] {
  const seen: QuoteSeen[] = [];
  page.on('response', (response: Response) => {
    if (!response.url().endsWith(STOREFRONT_RELAY_PATHS.cartQuote) || response.status() !== 200) return;
    const sent = response.request().postDataJSON() as { destination?: { stopdesk?: boolean } } | null;
    void response.json().then((body: { total: number }) => {
      seen.push({ stopdesk: sent?.destination?.stopdesk ?? null, total: body.total });
    });
  });
  return seen;
}

const soldOutQuoteOf = (quote: object, variantId: string) => ({
  ...quote,
  available: false,
  quoteToken: null,
  expiresAt: null,
  lineProblems: [{ variantId, reason: 'sold-out' }],
});

async function refuseVariant(page: Page, variantId: string): Promise<void> {
  await page.route(`**${STOREFRONT_RELAY_PATHS.cartQuote}`, async (route) => {
    const response = await route.fetch();
    const quote = (await response.json()) as object;
    const isAsked = (route.request().postData() ?? '').includes(`"variantId":"${variantId}"`);
    await route.fulfill({ response, json: isAsked ? soldOutQuoteOf(quote, variantId) : quote });
  });
}

const hasFocus = (page: Page, selector: string): Promise<boolean> =>
  page.evaluate((target) => document.activeElement === document.querySelector(target), selector);

/** Waits two frames, so a screenshot is never taken before the first paint. */
async function painted(page: Page): Promise<void> {
  await page.evaluate(
    () =>
      new Promise<void>((resolve) => {
        requestAnimationFrame(() => {
          requestAnimationFrame(() => {
            resolve();
          });
        });
      }),
  );
}

describe('the cash-on-delivery checkout in a browser', () => {
  let browser: Browser;

  beforeAll(async () => {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
  });

  it('orders two of a variant: the desk switch changes the fee, the shown total is the quote total, then success', async () => {
    const page = await browser.newPage();
    try {
      // Arrange
      const quotes = recordQuotes(page);
      await openOrderableProduct(page, ARABIC_HOST);
      await page.locator('.variant-picker .quantity button').last().click();
      await fillForm(page, 'ar');
      const homePrice = page.locator('[data-delivery="home"] .delivery-price');
      const deskPrice = page.locator('[data-delivery="desk"] .delivery-price');
      await homePrice.waitFor();
      await deskPrice.waitFor();
      const shownBefore = await page.getByTestId('summary-delivery').textContent();

      // Act
      await page.check('#cod-form input[name="deliveryType"][value="desk"]');
      const deskText = await deskPrice.textContent();
      await expect.poll(() => page.getByTestId('summary-delivery').textContent()).toBe(deskText);
      await expect.poll(() => quotes.some((quote) => quote.stopdesk === true), { timeout: QUOTE_SETTLE_MS }).toBe(true);
      const deskTotal = (): string => String([...quotes].reverse().find((quote) => quote.stopdesk === true)?.total);

      // Assert
      expect(await homePrice.textContent()).not.toBe(deskText);
      expect(shownBefore).not.toBe(deskText);
      const shownAgainstQuoted = async (): Promise<string> => {
        const shown = digitsOf((await page.getByTestId('summary-total').textContent()) ?? '');
        return shown === deskTotal() ? 'equal' : `shown ${shown}, quoted ${deskTotal()}`;
      };
      await expect.poll(shownAgainstQuoted, { timeout: QUOTE_SETTLE_MS }).toBe('equal');
      await painted(page);
      await page.screenshot({ path: join(SCREENSHOT_DIR, 'checkout-product-form.png'), fullPage: true });
      await page.locator('#cod-form button[type="submit"]').click();
      await page.waitForURL(/\/success$/, { timeout: QUOTE_SETTLE_MS });
      // The server renders the generic message; the order number appears once the page hydrates and reads the tab.
      await page.getByTestId('order-number').waitFor({ timeout: QUOTE_SETTLE_MS });
      await expect(page.getByTestId('order-number').isVisible()).resolves.toBe(true);
    } finally {
      await page.close();
    }
  });

  it.each([
    { host: ARABIC_HOST, locale: 'ar' },
    { host: ENGLISH_HOST, locale: 'en' },
  ] as const)(
    'says a size is sold out and keeps what was typed for another size: $locale',
    async ({ host, locale }) => {
      const page = await browser.newPage();
      try {
        const otherSize = '.variant-picker .option-group button[aria-pressed="false"]';
        await openOrderableProduct(page, host, otherSize);
        await fillForm(page, locale);
        const soldOut = await page.locator('.variant-picker').getAttribute('data-variant-id');
        await refuseVariant(page, soldOut ?? '');

        await page.locator('.variant-picker .quantity button').last().click();
        const notice = page.locator('#cod-form[role="alert"]');
        await notice.waitFor({ timeout: QUOTE_SETTLE_MS });
        const told = await notice.textContent();
        const tookFocus = await hasFocus(page, '#cod-form');
        await page.locator('.variant-picker .buy-now').click();
        await expect.poll(() => hasFocus(page, '#cod-form')).toBe(true);
        const fieldsWhileRefused = await page.locator('#cod-form input').count();
        await page.locator(otherSize).first().click();
        await page.locator('#cod-form input[name="name"]').waitFor({ timeout: QUOTE_SETTLE_MS });

        expect(told).toContain(formatMessage(locale, 'checkout.lineProblem.sold-out'));
        expect(tookFocus).toBe(false);
        expect(fieldsWhileRefused).toBe(0);
        expect(await page.inputValue('#cod-form input[name="name"]')).toBe(BUYER.name);
        expect(await page.inputValue('#cod-form input[name="phone"]')).toBe(BUYER.phone);
        expect(await page.inputValue('#cod-form select[name="wilaya"]')).toBe(ALGIERS);
      } finally {
        await page.close();
      }
    },
  );

  it('moves focus to the notice that replaces the form in use, and leaves it alone for a later sold-out size', async () => {
    const page = await browser.newPage();
    try {
      const sizes = page.locator('.variant-picker .option-group').first().locator('button');
      await openOrderableProduct(page, ENGLISH_HOST, '.variant-picker .option-group button[aria-pressed="false"]');
      await fillForm(page, 'en');
      const pressed = await sizes.evaluateAll((all) => all.findIndex((size) => size.ariaPressed === 'true'));
      await refuseVariant(page, (await page.locator('.variant-picker').getAttribute('data-variant-id')) ?? '');
      const notice = page.locator('#cod-form[role="alert"]');

      await page.fill('#cod-form input[name="phone"]', '0555123457');
      await notice.waitFor({ timeout: QUOTE_SETTLE_MS });
      await expect.poll(() => hasFocus(page, '#cod-form')).toBe(true);
      await sizes.nth(pressed === 0 ? 1 : 0).click();
      await page.locator('#cod-form input[name="name"]').waitFor({ timeout: QUOTE_SETTLE_MS });
      await sizes.nth(pressed).click();
      await notice.waitFor({ timeout: QUOTE_SETTLE_MS });
      await painted(page);

      expect(await hasFocus(page, '#cod-form')).toBe(false);
    } finally {
      await page.close();
    }
  });

  it('moves focus to the notice when the order itself is refused', async () => {
    const page = await browser.newPage();
    try {
      await openOrderableProduct(page, ENGLISH_HOST);
      const signed = page.waitForResponse(
        async (response) =>
          response.url().endsWith(STOREFRONT_RELAY_PATHS.cartQuote) &&
          (response.request().postData() ?? '').includes('townOns') &&
          ((await response.json()) as { quoteToken: string | null }).quoteToken !== null,
      );
      await fillForm(page, 'en');
      const quote = (await (await signed).json()) as object;
      const variantId = await page.locator('.variant-picker').getAttribute('data-variant-id');
      await page.route(`**${STOREFRONT_RELAY_PATHS.orders}`, (route) =>
        route.fulfill({ status: 409, json: { code: 'QUOTE_MISMATCH', quote: soldOutQuoteOf(quote, variantId ?? '') } }),
      );
      await page.getByTestId('summary-total').waitFor({ timeout: QUOTE_SETTLE_MS });

      await page.locator('#cod-form button[type="submit"]').click();
      await page.locator('#cod-form[role="alert"]').waitFor({ timeout: QUOTE_SETTLE_MS });

      await expect.poll(() => hasFocus(page, '#cod-form')).toBe(true);
    } finally {
      await page.close();
    }
  });

  it('keeps an added line across a reload, and the checkout orders it through the form', async () => {
    const page = await browser.newPage();
    try {
      // Arrange
      await openOrderableProduct(page, ARABIC_HOST);
      const variantId = await page.locator('.variant-picker').getAttribute('data-variant-id');

      // Act
      await page.locator(ADD_TO_CART).click();
      await page.reload();
      await page.goto(urlOf(ARABIC_HOST, '/cart'));
      // The server renders an empty cart; the stored lines appear once the page hydrates.
      await page.locator('.cart-lines').waitFor({ timeout: QUOTE_SETTLE_MS });

      // Assert
      // The list renders before its lines' prices: poll the count instead of reading it once.
      await expect.poll(() => page.getByTestId('cart-line-price').count(), { timeout: QUOTE_SETTLE_MS }).toBe(1);
      await page.goto(urlOf(ARABIC_HOST, '/checkout'));
      await page.locator('#cod-form').waitFor();
      await page.locator(`.summary-lines li[data-variant-id="${variantId ?? ''}"]`).waitFor();
    } finally {
      await page.close();
    }
  });

  it("refuses another store's id on the provinces relay", async () => {
    const page = await browser.newPage();
    try {
      // Arrange
      await page.goto(urlOf(ARABIC_HOST, '/'));

      // Act
      const status = await page.evaluate(
        async (path) => (await fetch(path)).status,
        `/api/store/provinces/${ALGIERS}?storeId=${FOREIGN_STORE_ID}`,
      );

      // Assert
      expect(status).toBe(400);
    } finally {
      await page.close();
    }
  });

  it.each([
    { host: ARABIC_HOST, locale: 'ar', path: 'product' },
    { host: ENGLISH_HOST, locale: 'en', path: '/checkout' },
    { host: ENGLISH_HOST, locale: 'en', path: '/cart' },
  ] as const)('never scrolls sideways at 375 px: $locale $path', async ({ host, locale, path }) => {
    const page = await browser.newPage({ viewport: { width: PHONE_WIDTH, height: PHONE_HEIGHT } });
    try {
      // Arrange
      if (path === 'product') {
        await openOrderableProduct(page, host);
        await fillForm(page, locale);
      } else {
        await page.goto(urlOf(host, path));
      }
      // The store's lang and dir reach <html> after hydration (D3221); measure the width once they have.
      await page.waitForFunction((expected) => document.documentElement.lang === expected, locale);

      // Act
      await painted(page);
      const width = await page.evaluate(() => document.documentElement.scrollWidth);

      // Assert
      await expect(page.locator('html').getAttribute('lang')).resolves.toBe(locale);
      expect(width).toBeLessThanOrEqual(PHONE_WIDTH);
    } finally {
      await page.close();
    }
  });
});

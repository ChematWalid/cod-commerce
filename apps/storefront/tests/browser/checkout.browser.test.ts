import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { formatMessage, STOREFRONT_RELAY_PATHS, type StorefrontLocale } from '@cod/shared';
import { type Browser, chromium, type Page, type Response } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';

/** The storefront port; Chromium resolves every `*.localhost` name to the loopback address. */
const STOREFRONT_PORT = process.env['STOREFRONT_PORT'] ?? '3001';
/** Where the screenshots go (`SCREENSHOT_DIR`): this package's git-ignored `test-results`. */
const SCREENSHOT_DIR = process.env['SCREENSHOT_DIR'] ?? join(__dirname, '../../test-results');

/** The demo seed's Arabic store, which lists the demo products, and its English second store, which lists none. */
const ARABIC_HOST = 'demo.localhost';
const ENGLISH_HOST = 'demo2.localhost';
/** Algiers: a wilaya every store's default fee table prices, home and desk. */
const ALGIERS = '16';
/** Synthetic buyer: a mobile in the national spelling, a made-up name and address. */
const BUYER = { name: 'Test Buyer', phone: '0555123456', address: 'Rue de test 1' } as const;
/** A store id that is not the host's: the relay names the store itself and refuses any other. */
const FOREIGN_STORE_ID = '7000000000000000001';
const PHONE_WIDTH = 375;
const PHONE_HEIGHT = 812;
const QUOTE_SETTLE_MS = 15_000;

const urlOf = (host: string, path: string): string => `http://${host}:${STOREFRONT_PORT}${path}`;

/** The whole units of a shown amount: every digit, Arabic-Indic ones read as Latin, nothing else. */
function digitsOf(text: string): string {
  return Array.from(text)
    .map((char) => {
      const arabic = '٠١٢٣٤٥٦٧٨٩'.indexOf(char);
      return arabic >= 0 ? String(arabic) : char;
    })
    .filter((char) => /\d/.test(char))
    .join('');
}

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

/** The product page's "add to cart" button. */
const ADD_TO_CART = '.variant-picker button.button:not(.buy-now)';

/**
 * Waits until React has hydrated the element of `selector`: a click on the server-rendered markup before that is
 * lost, and the slower CI runner often loads the page before hydration ends. React tags every hydrated element with
 * its props under a `__reactProps` key.
 */
async function untilHydrated(page: Page, selector: string): Promise<void> {
  await page.waitForFunction((target) => {
    const element = document.querySelector(target);
    return element !== null && Object.keys(element).some((key) => key.startsWith('__reactProps'));
  }, selector);
}

/** Opens the first listed product that can be ordered: its "add to cart" is enabled and its page holds the form. */
async function openOrderableProduct(page: Page, host: string): Promise<void> {
  await page.goto(urlOf(host, '/products'));
  const links = await page
    .locator('a[href*="/product/"]')
    .evaluateAll((anchors) => [...new Set(anchors.map((anchor) => (anchor as HTMLAnchorElement).href))]);
  for (const link of links) {
    await page.goto(link);
    const orderable = await page.locator(ADD_TO_CART).isEnabled();
    if (orderable && (await page.locator('#cod-form').count()) === 1) {
      await untilHydrated(page, ADD_TO_CART);
      return;
    }
  }
  throw new Error(`${host} lists no product that can be ordered`);
}

/** Fills the buyer, Algiers and a commune with a desk, so both methods are open and priced. */
async function fillForm(page: Page, locale: StorefrontLocale): Promise<void> {
  await page.fill('#cod-form input[name="name"]', BUYER.name);
  await page.fill('#cod-form input[name="phone"]', BUYER.phone);
  await page.locator('#cod-form select[name="wilaya"]:not([disabled])').selectOption(ALGIERS);
  const communes = page.locator('#cod-form select[name="commune"]:not([disabled])');
  await communes.waitFor();
  const desk = formatMessage(locale, 'checkout.deskAvailable');
  const value = await communes.evaluate(
    (select, label) =>
      [...(select as HTMLSelectElement).options].find((option) => option.text.includes(label))?.value ?? '',
    desk,
  );
  expect(value, 'Algiers has a commune with a desk').not.toBe('');
  await communes.selectOption(value);
  const address = page.locator('#cod-form input[name="address"]');
  if ((await address.count()) === 1) await address.fill(BUYER.address);
}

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
      await expect(page.getByTestId('cart-line-price').count()).resolves.toBe(1);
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

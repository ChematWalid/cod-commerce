import { formatMessage, STOREFRONT_RELAY_PATHS, type StorefrontLocale } from '@cod/shared';
import type { Page, Response } from 'playwright-core';
import { expect } from 'vitest';

/** The storefront port; Chromium resolves every `*.localhost` name to the loopback address. */
const STOREFRONT_PORT = process.env['STOREFRONT_PORT'] ?? '3001';
/** Algiers: a wilaya every store's default fee table prices, home and desk. */
const ALGIERS = '16';
const QUOTE_SETTLE_MS = 20_000;
/** Synthetic buyer: a mobile in the national spelling, a made-up name and address. */
export const BUYER = { name: 'Amina Buyer', phone: '0555123456', address: 'Rue de test 1' } as const;

/** The storefront URL of `path` on `host`. */
export const urlOf = (host: string, path: string): string => `http://${host}:${STOREFRONT_PORT}${path}`;

/** The whole units of a shown amount: every digit, Arabic-Indic ones read as Latin, nothing else. */
export function digitsOf(text: string): string {
  return Array.from(text)
    .map((char) => {
      const arabic = '٠١٢٣٤٥٦٧٨٩'.indexOf(char);
      return arabic >= 0 ? String(arabic) : char;
    })
    .filter((char) => /\d/.test(char))
    .join('');
}

/** The product page's "add to cart" button. */
export const ADD_TO_CART = '.variant-picker button.button:not(.buy-now)';

/**
 * Waits until React has hydrated the element of `selector`: a click on the server-rendered markup before that is
 * lost, and the slower CI runner often loads the page before hydration ends. React tags every hydrated element with
 * its props under a `__reactProps` key.
 */
export async function untilHydrated(page: Page, selector: string): Promise<void> {
  await page.waitForFunction((target) => {
    const element = document.querySelector(target);
    return element !== null && Object.keys(element).some((key) => key.startsWith('__reactProps'));
  }, selector);
}

/** Opens the first listed product that can be ordered and whose page holds `needed`: the form unless said otherwise. */
export async function openOrderableProduct(page: Page, host: string, needed = '#cod-form'): Promise<void> {
  await page.goto(urlOf(host, '/products'));
  const links = await page
    .locator('a[href*="/product/"]')
    .evaluateAll((anchors) => [...new Set(anchors.map((anchor) => (anchor as HTMLAnchorElement).href))]);
  for (const link of links) {
    await page.goto(link);
    const orderable = await page.locator(ADD_TO_CART).isEnabled();
    if (orderable && (await page.locator(needed).count()) > 0) {
      await untilHydrated(page, ADD_TO_CART);
      return;
    }
  }
  throw new Error(`${host} lists no product that can be ordered`);
}

/** Fills the buyer, Algiers and a commune with a desk, so both methods are open and priced. */
export async function fillForm(page: Page, locale: StorefrontLocale): Promise<void> {
  await untilHydrated(page, '#cod-form');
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

const bodyDroppedByNavigation = (): void => undefined;

export function recordSignedQuotes(page: Page): readonly boolean[] {
  const signed: boolean[] = [];
  page.on('response', (response: Response) => {
    if (!response.url().endsWith(STOREFRONT_RELAY_PATHS.cartQuote) || response.status() !== 200) return;
    const sent = response.request().postDataJSON() as { destination?: { townOns?: string; stopdesk?: boolean } } | null;
    const destination = sent?.destination;
    if (destination?.townOns === undefined) return;
    response
      .json()
      .then((body: { quoteToken: string | null }) => {
        if (body.quoteToken !== null) signed.push(destination.stopdesk === true);
      })
      .catch(bodyDroppedByNavigation);
  });
  return signed;
}

export async function untilChosenMethodSigned(page: Page, signed: readonly boolean[]): Promise<void> {
  const chosen = await page.locator('#cod-form input[name="deliveryType"]:checked').getAttribute('value');
  await expect.poll(() => signed.includes(chosen === 'desk'), { timeout: QUOTE_SETTLE_MS }).toBe(true);
}

export const soldOutQuoteOf = (quote: object, variantId: string) => ({
  ...quote,
  available: false,
  quoteToken: null,
  expiresAt: null,
  lineProblems: [{ variantId, reason: 'sold-out' }],
});

export async function refuseVariant(page: Page, variantId: string): Promise<void> {
  await page.route(`**${STOREFRONT_RELAY_PATHS.cartQuote}`, async (route) => {
    const response = await route.fetch();
    const quote = (await response.json()) as object;
    const isAsked = (route.request().postData() ?? '').includes(`"variantId":"${variantId}"`);
    await route.fulfill({ response, json: isAsked ? soldOutQuoteOf(quote, variantId) : quote });
  });
}

export const hasFocus = (page: Page, selector: string): Promise<boolean> =>
  page.evaluate((target) => document.activeElement === document.querySelector(target), selector);

import { mkdirSync } from 'node:fs';
import { join } from 'node:path';
import { publicOrderAcceptedSchema, STOREFRONT_RELAY_PATHS } from '@cod/shared';
import { type Browser, chromium, type Page, type Response } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { codOrdersOf, onStore, signIn } from './admin-api';
import { digitsOf, fillForm, openOrderableProduct } from './cod-form';

/** Where the screenshots go (`SCREENSHOT_DIR`): this package's git-ignored `test-results`. */
const SCREENSHOT_DIR = process.env['SCREENSHOT_DIR'] ?? join(__dirname, '../../test-results');
/** The demo seed's Arabic store, which lists the demo products, and its owner (`DEMO_OWNER_PASSWORD`). */
const DEMO_SUBDOMAIN = 'demo';
const DEMO_HOST = `${DEMO_SUBDOMAIN}.localhost`;
const DEMO_OWNER_EMAIL = 'owner@demo.example.test';
const CREATED = 201;
/** An order number as intake issues it: `#` and eight digits (D3405). */
const ORDER_NUMBER = /^#\d{8}$/;
const SUBMIT_SETTLE_MS = 20_000;
const PENDING = 'Pending';

/** The relay's order answer as the page received it. */
interface OrderAnswer {
  readonly status: number;
  readonly body: unknown;
}

/**
 * Records the delivery method (`stopdesk`) of every signed quote of a body naming a commune. Confirm is tappable at
 * once (#454) but places no order until the chosen method's signed quote is held, so a tap before it does nothing.
 */
function recordSignedQuotes(page: Page): boolean[] {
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
      // A late answer whose body Chromium dropped on the way to /success is not the quote this test waits for.
      .catch(() => undefined);
  });
  return signed;
}

/**
 * Captures the first order POST's answer by fetching it through the route: the page navigates to `/success` as soon
 * as it reads the answer, and Chromium then drops the response body, so `response.json()` after the fact can fail.
 */
async function captureOrderAnswer(page: Page): Promise<() => Promise<OrderAnswer>> {
  let settle: (answer: OrderAnswer) => void = () => undefined;
  const answered = new Promise<OrderAnswer>((resolve) => {
    settle = resolve;
  });
  await page.route(`**${STOREFRONT_RELAY_PATHS.orders}`, async (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    const response = await route.fetch();
    settle({ status: response.status(), body: await response.json() });
    return route.fulfill({ response });
  });
  return () => answered;
}

/**
 * The P3.S4a browser criterion (plan Task 16, D3419): a buyer orders from a product page through the COD form, the
 * live intake answers 201 with an order number, `/success` shows that number, and the merchant's `codOrders` lists the
 * order as pending in the store it was placed on. Every wait is on a response or a locator, never on a timer.
 */
describe('a cash-on-delivery order placed in a browser reaches the merchant', () => {
  let browser: Browser;

  beforeAll(async () => {
    mkdirSync(SCREENSHOT_DIR, { recursive: true });
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
  });

  it('submits the product form, shows the order number on /success, and codOrders lists the order pending', async () => {
    const password = process.env['DEMO_OWNER_PASSWORD'];
    if (password === undefined) throw new Error('DEMO_OWNER_PASSWORD is not set: the merchant check signs in with it');
    const page = await browser.newPage();
    try {
      // Arrange
      await openOrderableProduct(page, DEMO_HOST);
      const signed = recordSignedQuotes(page);
      await fillForm(page, 'ar');
      const desk =
        (await page.locator('#cod-form input[name="deliveryType"]:checked').getAttribute('value')) === 'desk';
      await expect.poll(() => signed.includes(desk), { timeout: SUBMIT_SETTLE_MS }).toBe(true);
      const submit = page.locator('#cod-form button[type="submit"]');

      const orderAnswer = await captureOrderAnswer(page);

      // Act
      await submit.click();
      const answer = await orderAnswer();
      const status = answer.status;
      const order = publicOrderAcceptedSchema.parse(answer.body);
      await page.waitForURL(/\/success$/, { timeout: SUBMIT_SETTLE_MS });
      const shown = (await page.getByTestId('order-number').textContent()) ?? '';
      await page.screenshot({ path: join(SCREENSHOT_DIR, 'checkout-submit-success.png'), fullPage: true });
      const { session, storeId } = await onStore(await signIn(DEMO_OWNER_EMAIL, password), DEMO_SUBDOMAIN);
      const pending = await codOrdersOf(session, storeId, PENDING);

      // Assert
      expect(status).toBe(CREATED);
      expect(order.track).toMatch(ORDER_NUMBER);
      expect(digitsOf(shown)).toBe(digitsOf(order.track ?? ''));
      expect(pending.filter((row) => row.id === order.id)).toEqual([
        { id: order.id, storeId, status: PENDING, orderNumber: order.track },
      ]);
    } finally {
      await page.close();
    }
  });
});

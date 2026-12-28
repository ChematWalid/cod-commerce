import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { placeOrder, type PlacedOrder, storeAndVariant } from './dispatch-fixtures';

const runId = Date.now().toString(36);
const ORIGIN = new URL(DASHBOARD_URL).origin;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };
const PRODUCT = 'Linen shirt';
const WARNS = { warnings: [{ checkId: 'stock', message: 'stock.short', lines: [PRODUCT] }] };
const WORDS = {
  en: { anyway: 'Confirm anyway', cancel: 'Cancel', short: 'Not enough stock', retry: 'Try again' },
  ar: { anyway: 'تأكيد على أي حال', cancel: 'إلغاء', short: 'المخزون غير كافٍ', retry: 'إعادة المحاولة' },
} as const;

describe('an order that is short on stock', () => {
  let browser: Browser;
  let page: Page;
  let variantId = '';
  const orders: Partial<Record<'en' | 'ar', PlacedOrder>> = {};

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const store = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    variantId = store.variantId;
    for (const language of ['en', 'ar'] as const) {
      orders[language] = await placeOrder(setup, ORIGIN, {
        ...store,
        name: `Short ${language} ${runId}`,
        confirm: false,
      });
    }
    await setup.context().close();
  }, 180_000);

  afterAll(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
  });

  afterEach(async () => {
    await page.unrouteAll({ behavior: 'wait' });
    await page.context().close();
  });

  const shootBoth = async (name: string): Promise<void> => {
    for (const [size, viewport] of Object.entries({ desktop: DESKTOP, phone: PHONE })) {
      await page.setViewportSize(viewport);
      await page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/order-stock-${name}-${size}.png` });
    }
    await page.setViewportSize(DESKTOP);
  };

  it.each(['en', 'ar'] as const)(
    'says so on its page, asks before the confirm, then confirms (%s)',
    async (language) => {
      const words = WORDS[language];
      const id = orders[language]?.id ?? '';
      await page.route(`**/orders/${id}/pre-confirm`, (route) => route.fulfill({ json: WARNS }));
      await page.route(`**/orders/${id}/stock`, (route) =>
        route.fulfill({ json: { lines: [{ variantId, isShort: true, available: 0 }] } }),
      );
      await setDisplayLanguage(page, language);
      await page.goto(`${DASHBOARD_URL}/cod-orders/${id}`, { waitUntil: 'domcontentloaded' });
      await page.getByTestId('order-detail-line-stock').getByText(words.short).waitFor();
      const confirm = page.getByTestId('order-detail-confirm');
      const dialog = page.getByTestId('order-ops-confirm-warning');

      await confirm.click();
      await dialog.getByText(PRODUCT).waitFor();
      await shootBoth(`confirm-${language}`);
      await dialog.getByRole('button', { name: words.cancel, exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      const stillOffered = await confirm.isVisible();
      await confirm.click();
      await dialog.getByRole('button', { name: words.anyway }).click();
      await dialog.waitFor({ state: 'detached' });
      await confirm.waitFor({ state: 'detached' });

      expect(stillOffered).toBe(true);
      await setDisplayLanguage(page, 'en');
    },
  );

  it('says the stock could not be read, and reads it again when asked', async () => {
    const id = orders.en?.id ?? '';
    await page.route(`**/orders/${id}/stock`, (route) => route.fulfill({ status: 500, json: {} }));
    await setDisplayLanguage(page, 'en');
    await page.goto(`${DASHBOARD_URL}/cod-orders/${id}`, { waitUntil: 'domcontentloaded' });
    const failed = page.getByRole('alert').filter({ hasText: "couldn't check the stock" });
    await failed.waitFor();

    await page.unroute(`**/orders/${id}/stock`);
    await failed.getByRole('button', { name: WORDS.en.retry }).click();

    await failed.waitFor({ state: 'detached' });
  });
});

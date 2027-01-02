import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { carriersApi } from './carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { placeOrder, type PricedOrder, storeAndVariant } from './dispatch-fixtures';
import { createProduct } from './packs-fixtures';
import { adminApi } from './store-switcher-fixtures';

const runId = Date.now().toString(36);
const ORIGIN = new URL(DASHBOARD_URL).origin;
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };
const COAT_PRICE = 1_500;
const GLOVES_PRICE = 800;
const COAT = `Coat ${runId}`;
const WORDS = {
  en: {
    ...{ phone: /^Phone/, remove: /^Remove/, more: 'One more', refused: 'Not available today' },
    gone: "Can't compare with today's prices: a product in this order is no longer sold.",
  },
  ar: {
    ...{ phone: /^الهاتف/, remove: /^إزالة/, more: 'واحد أكثر', refused: 'غير متوفر اليوم' },
    gone: 'لا يمكن المقارنة بأسعار اليوم: أحد منتجات هذا الطلب لم يعد يُباع.',
  },
} as const;
const LANGUAGES = ['en', 'ar'] as const;

const digitsOf = (text: string): number => Number(text.replace(/[^0-9]/gu, ''));
const overflowsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

describe('correcting an order with a product no longer sold', () => {
  let browser: Browser;
  let page: Page;
  let productIds: readonly string[] = [];
  const orders: Partial<Record<(typeof LANGUAGES)[number], PricedOrder>> = {};

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const { storeId } = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    const coat = await createProduct(setup, { title: COAT, price: COAT_PRICE });
    const gloves = await createProduct(setup, { title: `Gloves ${runId}`, price: GLOVES_PRICE });
    productIds = [coat.id, gloves.id];
    const variantId = coat.variants[0]?.id ?? '';
    const items = [
      { variantId, quantity: 1 },
      { variantId: gloves.variants[0]?.id ?? '', quantity: 1 },
    ];
    for (const language of LANGUAGES) {
      const name = `Gone ${language} ${runId}`;
      orders[language] = await placeOrder(setup, ORIGIN, { storeId, variantId, items, name, confirm: false });
    }
    await adminApi(setup, 'mutation ($id: ID!) { setCatalogProductStatus(id: $id, status: draft) { id } }', {
      id: coat.id,
    });
    await setup.context().close();
  }, 180_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    for (const { id } of Object.values(orders)) {
      await carriersApi(cleanup, `${ORIGIN}/orders/cancel/${id}`, 'POST', {});
    }
    for (const id of productIds) {
      await adminApi(cleanup, 'mutation ($id: ID!) { deleteCatalogProduct(id: $id) }', { id });
    }
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
  });

  afterEach(async () => {
    await setDisplayLanguage(page, 'en');
    await page.context().close();
  });

  const shootBoth = async (name: string): Promise<void> => {
    for (const [size, viewport] of Object.entries({ desktop: DESKTOP, phone: PHONE })) {
      await page.setViewportSize(viewport);
      await page.getByTestId('order-form-no-price-today').scrollIntoViewIfNeeded();
      expect(await overflowsSideways(page)).toBe(false);
      await page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/order-edit-gone-${name}-${size}.png` });
    }
    await page.setViewportSize(DESKTOP);
  };

  it.each(LANGUAGES)(
    'keeps it at the price agreed, says what it cannot compare, and takes it out (%s)',
    async (language) => {
      const words = WORDS[language];
      const { id = '', total = 0 } = orders[language] ?? {};
      await setDisplayLanguage(page, language);
      await page.goto(`${DASHBOARD_URL}/cod-orders/${id}/edit`, { waitUntil: 'domcontentloaded' });
      const shownTotal = async () => digitsOf(await page.getByTestId('order-form-total').innerText());
      const save = page.getByTestId('order-form-submit');

      await page.getByRole('textbox', { name: words.phone }).fill('0555998877');
      await page.getByTestId('order-form-no-price-today').getByText(words.gone).waitFor();
      await expect.poll(() => save.isEnabled()).toBe(true);
      expect(await shownTotal()).toBe(total);
      await shootBoth(language);

      const coat = page.getByTestId('order-form-lines-list').getByRole('listitem').filter({ hasText: COAT });
      await coat.getByRole('button', { name: words.more, exact: true }).click();
      await coat.getByText(words.refused).waitFor();
      await expect.poll(() => save.isDisabled()).toBe(true);
      await coat.getByRole('button', { name: words.remove }).click();
      await expect.poll(shownTotal).toBe(total - COAT_PRICE);
      await expect.poll(() => save.isEnabled()).toBe(true);
      await save.click();
      await page.waitForURL(new RegExp(`/cod-orders/${id}$`, 'u'));
      const items = page.getByTestId('order-detail-items-table').filter({ visible: true }).first();
      await items.waitFor();
      await expect.poll(() => items.getByText(COAT).count()).toBe(0);
    },
  );
});

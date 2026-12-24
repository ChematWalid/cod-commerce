import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { type PlacedOrder, placeOrder, storeAndVariant } from './dispatch-fixtures';

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };
const ORIGIN = new URL(DASHBOARD_URL).origin;
/** A buyer of this run alone, so the merge finds no other test's order. */
const BUYER_PHONE = `+2135${String(Date.now()).slice(-8)}`;
const CSV_HINT_AR = 'يحذف إكسل الصفر الأول من أرقام الهاتف عند فتح ملف CSV';

const shoot = (page: Page, name: string) =>
  page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/order-${name}.png` });
const overflowsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

/** The orders list narrowed to the run's buyer. */
const openPair = async (page: Page): Promise<void> => {
  const query = new URLSearchParams({ tab: 'all', q: BUYER_PHONE });
  await page.goto(`${DASHBOARD_URL}/cod-orders?${query.toString()}`, { waitUntil: 'domcontentloaded' });
  await expect.poll(() => page.locator('[data-testid="order-ops-order-row"]:visible').count()).toBe(2);
};
const openMerge = async (page: Page, item: string): Promise<void> => {
  // Newest first: the newer duplicate is the one that is cancelled.
  await page.locator('[data-testid="order-ops-row-menu"]:visible').first().click();
  await page.getByRole('menuitem', { name: item }).click();
  await page.getByTestId('order-ops-merge-order-dialog').waitFor();
};

describe('merging and exporting from the orders list (#515, #529)', () => {
  let browser: Browser;
  let page: Page;
  let older: PlacedOrder;
  let newer: PlacedOrder;

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const store = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    const order = { ...store, name: 'Merge Buyer', phone: BUYER_PHONE, confirm: false };
    older = await placeOrder(setup, ORIGIN, order);
    newer = await placeOrder(setup, ORIGIN, order);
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
    await page.context().close();
  });

  it.each([
    ['en', 'Order #23, name, phone, item'],
    ['ar', 'الطلب #23، الاسم، الهاتف، المنتج'],
  ] as const)('shows the whole hint of the search field (%s)', async (language, name) => {
    await setDisplayLanguage(page, language);
    await page.goto(`${DASHBOARD_URL}/cod-orders?tab=all`, { waitUntil: 'domcontentloaded' });
    const search = page.getByRole('searchbox', { name });
    await search.waitFor();

    // A placeholder has no size of its own, so the same words are typed and measured.
    const [shown, needed] = await search.evaluate((field: HTMLInputElement) => {
      field.value = field.placeholder;
      const widths = [field.clientWidth, field.scrollWidth];
      field.value = '';
      return widths;
    });

    expect(needed).toBeLessThanOrEqual(shown ?? 0);
    await shoot(page, `search-${language}-desktop`);
  });

  it('warns that Excel cuts phone numbers in a CSV, only for a layout that has them', async () => {
    await setDisplayLanguage(page, 'ar');
    await page.setViewportSize(PHONE);
    await page.goto(`${DASHBOARD_URL}/cod-orders?tab=all`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId('order-ops-export').click();
    const dialog = page.getByTestId('order-ops-export-dialog');
    const hint = dialog.getByText(CSV_HINT_AR);
    await dialog.getByRole('combobox', { name: 'الملف' }).waitFor();
    expect(await hint.count()).toBe(0);

    await dialog.getByRole('combobox', { name: 'الملف' }).click();
    await page.getByRole('option', { name: 'CSV (.csv)' }).click();
    await hint.waitFor();
    expect(await overflowsSideways(page)).toBe(false);
    await shoot(page, 'export-csv-ar-phone');

    await dialog.getByRole('combobox', { name: 'التنسيق' }).click();
    await page.getByRole('option', { name: 'المحاسبة (المبالغ فقط)' }).click();
    await hint.waitFor({ state: 'detached' });
  });

  it('says what a merge leaves behind, and links the two orders afterwards', async () => {
    await setDisplayLanguage(page, 'ar');
    await page.setViewportSize(PHONE);
    await openPair(page);
    await openMerge(page, 'دمج الطلب المكرر');
    await page.getByText('لا تُنقل من الطلب الملغى الإضافات').waitFor();
    expect(await overflowsSideways(page)).toBe(false);
    await shoot(page, 'merge-dialog-ar-phone');

    await page.goto(DASHBOARD_URL, { waitUntil: 'domcontentloaded' });
    await page.setViewportSize(DESKTOP);
    await page.getByTestId('account-menu').waitFor();
    await setDisplayLanguage(page, 'en');
    await openPair(page);
    await openMerge(page, 'Merge duplicate');
    await shoot(page, 'merge-dialog-en-desktop');
    const dialog = page.getByTestId('order-ops-merge-order-dialog');
    await dialog.getByRole('button', { name: 'Merge orders' }).click();
    await dialog.waitFor({ state: 'detached' });

    await page.goto(`${DASHBOARD_URL}/cod-orders/${newer.id}`, { waitUntil: 'domcontentloaded' });
    const link = page.getByTestId('order-detail-timeline-list').getByRole('link', { name: 'Open the other order' });
    await link.first().scrollIntoViewIfNeeded();
    await shoot(page, 'timeline-merge-link-en-desktop');
    await link.first().click();

    await expect.poll(() => new URL(page.url()).pathname).toContain(`/cod-orders/${older.id}`);
  });
});

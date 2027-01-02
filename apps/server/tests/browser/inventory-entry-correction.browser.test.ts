import { INVENTORY_MOVEMENTS_PAGE_TEST_ID } from '@cod/plugin-inventory';
import { type Browser, chromium, type Locator, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { DASHBOARD_URL } from './dashboard-pages';
import { isOnScreen, setDisplayLanguage } from './dashboard-session';
import {
  countStock,
  type CreatedProduct,
  createProduct,
  createStockStore,
  openPage,
  openStore,
  overflowsInShot,
  removeStockStore,
  shown,
} from './inventory-fixtures';

const runId = Date.now().toString(36);
const SUBDOMAIN = `came${runId}`;
const PRODUCT = `Mistyped ${runId}`;
const PHONE = { width: 375, height: 812 };
const TAP_TARGET_PX = 44;
const ROW_TIMEOUT_MS = 10_000;
const WORKER_WAIT = { timeout: 60_000, interval: 1_000 };

describe('correcting a stock entry from the movements page', { timeout: 120_000 }, () => {
  let browser: Browser;
  let page: Page;
  let storeId = '';
  let product: CreatedProduct;

  beforeAll(async () => {
    browser = await chromium.launch();
    storeId = await createStockStore(browser, SUBDOMAIN);
    const setup = await openStore(browser, SUBDOMAIN);
    product = await createProduct(setup, PRODUCT);
    await countStock(setup, [{ variantId: product.variants[0]?.id ?? '', quantity: 100, price: 400 }]);
    await setup.context().close();
  }, 240_000);

  afterAll(async () => {
    if (storeId !== '') await removeStockStore(browser, storeId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await openStore(browser, SUBDOMAIN);
  }, 60_000);

  afterEach(async () => {
    await page.context().close();
  });

  const openMovements = () =>
    openPage(page, `/inventory/movements?variantId=${product.variants[0]?.id ?? ''}`, INVENTORY_MOVEMENTS_PAGE_TEST_ID);
  const dialogOf = () => page.getByTestId('inventory-dialog');

  async function untilInLedger(row: Locator): Promise<void> {
    await vi.waitFor(async () => {
      await page.goto(`${DASHBOARD_URL}/finance/wallets?tab=wallets`, { waitUntil: 'domcontentloaded' });
      await row.waitFor({ timeout: ROW_TIMEOUT_MS });
    }, WORKER_WAIT);
  }

  it('fits a phone in Arabic, with a button and a dialog a thumb can use', async () => {
    await setDisplayLanguage(page, 'ar');
    await page.setViewportSize(PHONE);
    await openMovements();
    const button = page.getByRole('button', { name: /^تصحيح عدد الوحدات/ }).filter({ visible: true });
    await button.waitFor();
    const listOverflows = await overflowsInShot(page, 'entry-to-correct-ar-phone');
    const buttonBox = await button.boundingBox();

    await button.click();
    await dialogOf().getByLabel('كم وحدة وصلت فعلًا؟', { exact: true }).waitFor();
    const dialogOverflows = await overflowsInShot(page, 'correct-entry-ar-phone');

    expect([listOverflows, dialogOverflows]).toEqual([false, false]);
    expect(buttonBox?.height).toBeGreaterThanOrEqual(TAP_TARGET_PX);
    await expect.poll(() => isOnScreen(page, dialogOf())).toBe(true);
  });

  it('takes 90 of 100 units back, returns the focus to the button, and the ledger returns 36,000', async () => {
    await openMovements();
    const entry = shown(page, 'inventory-movement').filter({ hasText: '+100' });
    const button = entry.getByRole('button', { name: /^Correct the units/ });
    const came = dialogOf().getByLabel('How many units really came?', { exact: true });
    const save = dialogOf().getByRole('button', { name: 'Save', exact: true });

    await button.click();
    const prefilled = await came.inputValue();
    await save.click();
    await dialogOf().getByText('This number is already recorded.').waitFor();
    await came.fill('10');
    await save.click();
    await dialogOf().waitFor({ state: 'detached' });
    await entry.getByText('Corrected: 10 came').waitFor();
    await shown(page, 'inventory-movement').filter({ hasText: '90 fewer came' }).waitFor();

    expect(prefilled).toBe('100');
    await expect.poll(() => button.evaluate((element) => element === document.activeElement)).toBe(true);

    const rows = shown(page, 'finance-ledger-row').filter({ hasText: PRODUCT });
    const correction = rows.filter({ hasText: 'Corrects the purchase of' });
    const purchase = rows.filter({ hasNotText: 'Corrects the purchase of' });
    await untilInLedger(correction);

    expect(await correction.innerText()).toMatch(/In\s*36.000/);
    expect(await purchase.innerText()).toMatch(/Out\s*40.000/);
    const purchaseDay = await purchase.locator('time').innerText();
    expect(await correction.innerText()).toContain(`Corrects the purchase of ${purchaseDay}`);
  });
});

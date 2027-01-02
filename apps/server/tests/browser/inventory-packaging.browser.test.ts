import { INVENTORY_PACKAGING_PAGE_TEST_ID } from '@cod/plugin-inventory';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { setDisplayLanguage } from './dashboard-session';
import {
  createProduct,
  createStockStore,
  openPage,
  openStore,
  overflowsAfterShots,
  removeStockStore,
  shown,
} from './inventory-fixtures';

const runId = Date.now().toString(36);
const SUBDOMAIN = `pack-${runId}`;
const PRODUCT = `Kaftan ${runId}`;
const WORDS = {
  en: {
    ...{ add: 'Add packaging', name: 'Name', price: 'Price of one (DZD)', count: 'How many you have now' },
    ...{ search: 'Search for a product', save: 'Save', units: 'Units', adjust: 'Adjust' },
    ...{ archive: 'Archive', archived: 'Archived', more: 'More for' },
  },
  ar: {
    ...{ add: 'إضافة مادة تغليف', name: 'الاسم', price: 'سعر القطعة الواحدة (د.ج)', count: 'العدد الموجود لديك الآن' },
    ...{ search: 'ابحث عن منتج', save: 'حفظ', units: 'الوحدات', adjust: 'تعديل' },
    ...{ archive: 'أرشفة', archived: 'مؤرشفة', more: 'المزيد عن' },
  },
} as const;

describe('the packaging page', { timeout: 180_000 }, () => {
  let browser: Browser;
  let page: Page;
  let storeId = '';

  beforeAll(async () => {
    browser = await chromium.launch();
    storeId = await createStockStore(browser, SUBDOMAIN);
    page = await openStore(browser, SUBDOMAIN);
    await createProduct(page, PRODUCT);
  }, 240_000);

  afterAll(async () => {
    if (storeId !== '') await removeStockStore(browser, storeId);
    await browser.close();
  });

  it.each(['en', 'ar'] as const)(
    'adds a packaging for a product, corrects its count and archives it (%s)',
    async (language) => {
      const words = WORDS[language];
      const name = `Box ${language} ${runId}`;
      const row = () => shown(page, 'inventory-package').filter({ hasText: name });
      const dialog = page.getByTestId('inventory-dialog');
      await setDisplayLanguage(page, language);
      await openPage(page, '/inventory/packaging', INVENTORY_PACKAGING_PAGE_TEST_ID);

      await page.getByRole('button', { name: words.add }).click();
      await dialog.getByLabel(words.name, { exact: true }).fill(name);
      await dialog.getByLabel(words.price).fill('50');
      await dialog.getByLabel(words.count).fill('10');
      await dialog.getByLabel(words.search).fill(PRODUCT);
      await dialog.getByRole('button', { name: PRODUCT, exact: true }).click();
      const formOverflows = await overflowsAfterShots(page, `packaging-add-${language}`);
      await dialog.getByRole('button', { name: words.save }).click();
      await row().filter({ hasText: PRODUCT }).filter({ hasText: '10' }).waitFor();

      await row().getByRole('button', { name: words.adjust }).click();
      await dialog.getByLabel(words.units, { exact: true }).fill('3');
      await dialog.getByRole('button', { name: words.save }).click();
      await row().filter({ hasText: '13' }).waitFor();
      const listOverflows = await overflowsAfterShots(page, `packaging-${language}`);

      await row().getByRole('button', { name: words.more }).click();
      await page.getByRole('menuitem', { name: words.archive, exact: true }).click();
      await dialog.getByRole('button', { name: words.archive, exact: true }).click();
      await row().filter({ hasText: words.archived }).waitFor();

      expect([formOverflows, listOverflows]).toEqual([false, false]);
    },
  );
});

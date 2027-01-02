import { INVENTORY_MOVEMENTS_PAGE_TEST_ID, INVENTORY_STOCK_PAGE_TEST_ID } from '@cod/plugin-inventory';
import { SHELL_FORBIDDEN_TEST_ID } from '@cod/plugin-merchant-shell';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsOwner, setDisplayLanguage } from './dashboard-session';
import {
  countStock,
  type CreatedProduct,
  createProduct,
  createStockStore,
  openPage,
  openStore,
  overflowsAfterShots,
  removeStockStore,
  shown,
  variantRow,
} from './inventory-fixtures';

const runId = Date.now().toString(36);
const SUBDOMAIN = `inv${runId}`;
const STOCK_BLIND_EMAIL = 'settingsview@demo.example.test';
const LANGUAGES = ['en', 'ar'] as const;
type Language = (typeof LANGUAGES)[number];
const WORDS = {
  en: {
    ...{ add: 'Add stock', searchProduct: 'Search for a product', forAll: 'For all variants', quantity: 'Quantity' },
    ...{ applyToAll: 'Apply to all variants', adjust: 'Adjust', units: 'Units', save: 'Save', note: 'Note (optional)' },
    ...{ more: 'More for', movements: 'See movements', received: 'Received', soldOut: 'Sold out', low: 'Low' },
  },
  ar: {
    ...{ add: 'إضافة مخزون', searchProduct: 'ابحث عن منتج', forAll: 'لكل المتغيرات', quantity: 'الكمية' },
    ...{ applyToAll: 'تطبيق على كل المتغيرات', adjust: 'تعديل', units: 'الوحدات', save: 'حفظ' },
    ...{ note: 'ملاحظة (اختيارية)', more: 'المزيد عن', movements: 'عرض الحركات', received: 'استلام' },
    ...{ soldOut: 'نفد', low: 'منخفض' },
  },
} as const;

describe('the stock pages', () => {
  let browser: Browser;
  let page: Page;
  let storeId = '';
  const added: Partial<Record<Language, CreatedProduct>> = {};
  let shelf: CreatedProduct;
  let owned: CreatedProduct;

  beforeAll(async () => {
    browser = await chromium.launch();
    storeId = await createStockStore(browser, SUBDOMAIN);
    const setup = await openStore(browser, SUBDOMAIN);
    for (const language of LANGUAGES) {
      added[language] = await createProduct(setup, `Shirt ${language} ${runId}`, [
        { name: 'Model', values: ['Small', 'Large'] },
      ]);
    }
    shelf = await createProduct(setup, `Shelf ${runId}`, [{ name: 'Model', values: ['Red', 'Blue', 'Green'] }]);
    owned = await createProduct(setup, `Owned ${runId}`);
    const [red, blue, green] = shelf.variants;
    if (!red || !blue || !green) throw new Error('A product was created without its sizes');
    await countStock(setup, [
      { variantId: red.id, quantity: 0 },
      { variantId: blue.id, quantity: 2, lowQuantity: 5 },
      { variantId: green.id, quantity: 40, price: 900 },
    ]);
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
    await page.unrouteAll({ behavior: 'wait' });
    await page.context().close();
  });

  const openStock = (query = '') => openPage(page, `/inventory${query}`, INVENTORY_STOCK_PAGE_TEST_ID);

  it.each(LANGUAGES)(
    'adds stock to every size, adjusts one with a note, and shows both in its movements (%s)',
    async (language) => {
      const words = WORDS[language];
      const title = `Shirt ${language} ${runId}`;
      const small = added[language]?.variants.find(({ name }) => name.includes('Small'))?.name ?? '';
      await setDisplayLanguage(page, language);
      await openStock();

      await page.getByRole('button', { name: words.add, exact: true }).first().click();
      const panel = page.getByTestId('inventory-add');
      await panel.getByLabel(words.searchProduct).fill(title);
      await panel.getByRole('button', { name: title }).click();
      const forAll = panel.getByRole('group', { name: words.forAll });
      await forAll.getByLabel(words.quantity).fill('12');
      await forAll.getByRole('button', { name: words.applyToAll }).click();
      const addOverflows = await overflowsAfterShots(page, `add-${language}`);
      await panel.getByRole('button', { name: words.add, exact: true }).click();
      await panel.waitFor({ state: 'detached' });

      await openStock(`?q=${encodeURIComponent(title)}`);
      const row = variantRow(page, small);
      await row.getByRole('button', { name: words.adjust }).click();
      const dialog = page.getByTestId('inventory-dialog');
      await dialog.getByLabel(words.units, { exact: true }).fill('3');
      await dialog.getByLabel(words.note).fill('Found in the back');
      const adjustOverflows = await overflowsAfterShots(page, `adjust-${language}`);
      await dialog.getByRole('button', { name: words.save, exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      await row.getByText('15', { exact: true }).first().waitFor();
      const listOverflows = await overflowsAfterShots(page, `list-${language}`);

      await row.getByRole('button', { name: words.more }).click();
      await page.getByRole('menuitem', { name: words.movements }).click();
      await page.getByTestId(INVENTORY_MOVEMENTS_PAGE_TEST_ID).waitFor();
      const movements = shown(page, 'inventory-movement');
      await movements.filter({ hasText: 'Found in the back' }).waitFor();
      const entries = await movements.allInnerTexts();
      const movementsOverflow = await overflowsAfterShots(page, `movements-${language}`);

      expect(entries).toHaveLength(2);
      expect(entries[0]).toContain('+3');
      expect(entries[1]).toContain('+12');
      expect(entries.every((entry) => entry.includes(words.received))).toBe(true);
      expect([addOverflows, adjustOverflows, listOverflows, movementsOverflow]).not.toContain(true);
      await setDisplayLanguage(page, 'en');
    },
    120_000,
  );

  it('leaves the wallet alone for goods already paid for, asks anew each time, and says so in the movements', async () => {
    const wallet = page.getByRole('switch', { name: 'Take the cost from a wallet' });
    await openStock('?panel=add');
    const panel = page.getByTestId('inventory-add');
    await panel.getByLabel(WORDS.en.searchProduct).fill(`Owned ${runId}`);
    await panel.getByRole('button', { name: `Owned ${runId}` }).click();
    await panel.getByLabel('Buy price (DZD)').fill('700');
    const switchesBeforeUnits = await wallet.count();
    await panel.getByLabel(WORDS.en.quantity).fill('4');
    await wallet.click();
    await panel.getByRole('button', { name: WORDS.en.add, exact: true }).click();
    await panel.waitFor({ state: 'detached' });

    await openStock(`?q=${encodeURIComponent(`Owned ${runId}`)}`);
    await variantRow(page, `Owned ${runId}`).getByRole('button', { name: WORDS.en.adjust }).click();
    const dialog = page.getByTestId('inventory-dialog');
    await dialog.getByLabel(WORDS.en.units, { exact: true }).fill('2');
    const isOnAgain = await wallet.isChecked();
    await wallet.click();
    await dialog.getByRole('button', { name: WORDS.en.save, exact: true }).click();
    await dialog.waitFor({ state: 'detached' });

    await openPage(
      page,
      `/inventory/movements?variantId=${owned.variants[0]?.id ?? ''}`,
      INVENTORY_MOVEMENTS_PAGE_TEST_ID,
    );
    const paid = shown(page, 'inventory-movement').filter({ hasText: 'Already paid for' });
    await expect.poll(() => paid.count()).toBe(2);
    expect([switchesBeforeUnits, isOnAgain]).toEqual([0, true]);
  });

  it('keeps the filters in the URL and shows only the sizes that match', async () => {
    await openStock();

    await page.getByRole('tab', { name: WORDS.en.low, exact: true }).click();
    await variantRow(page, 'Blue').getByText(WORDS.en.low, { exact: true }).waitFor();
    await expect.poll(() => variantRow(page, 'Red').count()).toBe(0);
    const lowUrl = page.url();
    await page.getByRole('tab', { name: WORDS.en.soldOut, exact: true }).click();
    await variantRow(page, 'Red').getByText(WORDS.en.soldOut, { exact: true }).waitFor();
    await expect.poll(() => variantRow(page, 'Blue').count()).toBe(0);
    await page.goBack();
    await variantRow(page, 'Blue').waitFor();
    await page.getByLabel('Search by product or SKU').fill(`nothing ${runId}`);
    await page.getByText('Nothing matches').waitFor();
    await page.getByRole('button', { name: 'Clear search and filters' }).click();
    await page.getByText(`Shelf ${runId}`).filter({ visible: true }).first().waitFor();

    expect(lowUrl).toContain('status=low');
    expect(page.url()).not.toContain('status=');
  });

  it('asks before it stops counting, names the product, and the product leaves the list', async () => {
    await openStock(`?q=${encodeURIComponent(`Shelf ${runId}`)}`);
    const green = variantRow(page, 'Green');

    await green.getByRole('button', { name: WORDS.en.more }).click();
    await page.getByRole('menuitem', { name: 'Stop counting' }).click();
    const dialog = page.getByTestId('inventory-dialog');
    const question = await dialog.getByRole('heading').innerText();
    await dialog.getByRole('button', { name: 'Stop counting' }).click();
    await dialog.waitFor({ state: 'detached' });
    await green.waitFor({ state: 'detached' });

    expect(question).toContain('Green');
  });

  it('downloads the stock as a CSV file', async () => {
    await openStock();

    await page.getByRole('button', { name: 'Download', exact: true }).click();
    const download = page.waitForEvent('download');
    await page.getByRole('menuitem', { name: 'CSV' }).click();

    expect((await download).suggestedFilename()).toBe('stock.csv');
  });

  it('says so when the stock cannot be read, and reads it again when asked', async () => {
    await page.route('**/inventory?*', (route) =>
      route.request().resourceType() === 'document' ? route.fallback() : route.fulfill({ status: 500, json: {} }),
    );
    await openStock();
    const failed = page.getByRole('alert').filter({ hasText: 'Something went wrong' }).first();
    await failed.waitFor();

    await page.unrouteAll({ behavior: 'wait' });
    await failed.getByRole('button', { name: 'Try again' }).click();

    await shown(page, 'inventory-product').first().waitFor();
    expect(await shown(page, 'inventory-product').first().isVisible()).toBe(true);
  });

  it.each(['/inventory', '/inventory/movements'])('refuses %s to a member who may not see stock', async (path) => {
    const member = await (await browser.newContext()).newPage();
    await loginAsOwner(member, DASHBOARD_URL, STOCK_BLIND_EMAIL);

    await member.goto(`${DASHBOARD_URL}${path}`, { waitUntil: 'domcontentloaded' });
    await member.getByTestId(SHELL_FORBIDDEN_TEST_ID).locator('*').first().waitFor();

    expect(await member.getByTestId(INVENTORY_STOCK_PAGE_TEST_ID).count()).toBe(0);
    expect(await member.getByTestId(INVENTORY_MOVEMENTS_PAGE_TEST_ID).count()).toBe(0);
    await member.context().close();
  });
});

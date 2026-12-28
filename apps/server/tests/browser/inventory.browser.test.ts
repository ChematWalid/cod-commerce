import { INVENTORY_MOVEMENTS_PAGE_TEST_ID, INVENTORY_STOCK_PAGE_TEST_ID } from '@cod/plugin-inventory';
import { SHELL_FORBIDDEN_TEST_ID } from '@cod/plugin-merchant-shell';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, loginAsOwner, setDisplayLanguage } from './dashboard-session';
import { countStock, createProduct, type CreatedProduct } from './inventory-fixtures';
import { archiveStore, chooseStore, createDisposableStore, expectSwitcherOn } from './store-switcher-fixtures';

const runId = Date.now().toString(36);
const SUBDOMAIN = `inv${runId}`;
const STOCK_BLIND_EMAIL = 'settingsview@demo.example.test';
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };
const PART = 100;
const CONFIRM_SHEET = '**/inventory/imports/*/confirm';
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

const shown = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true });
const variantRow = (page: Page, name: string) => shown(page, 'inventory-variant').filter({ hasText: name });
const overflowsSideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);

describe('the stock pages', () => {
  let browser: Browser;
  let page: Page;
  let storeId = '';
  const added: Partial<Record<Language, CreatedProduct>> = {};
  let shelf: CreatedProduct;
  let sheet: CreatedProduct;
  let firstPart: CreatedProduct;

  const openStore = async (): Promise<Page> => {
    const opened = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(opened, DASHBOARD_URL);
    await setDisplayLanguage(opened, 'en');
    await opened.goto(`${DASHBOARD_URL}/home`, { waitUntil: 'domcontentloaded' });
    await chooseStore(opened, SUBDOMAIN);
    await expectSwitcherOn(opened, SUBDOMAIN);
    return opened;
  };

  beforeAll(async () => {
    browser = await chromium.launch();
    const first = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(first, DASHBOARD_URL);
    const input = { name: `Stock ${runId}`, subdomain: SUBDOMAIN, language: 'ar' };
    storeId = (await createDisposableStore(first, input)).id;
    await first.context().close();
    const setup = await openStore();
    for (const language of LANGUAGES) {
      added[language] = await createProduct(setup, `Shirt ${language} ${runId}`, [
        { name: 'Model', values: ['Small', 'Large'] },
      ]);
    }
    shelf = await createProduct(setup, `Shelf ${runId}`, [{ name: 'Model', values: ['Red', 'Blue', 'Green'] }]);
    sheet = await createProduct(setup, `Sheet ${runId}`, [{ name: 'Model', values: ['One', 'Two', 'Three'] }]);
    firstPart = await createProduct(setup, `Part ${runId}`, [
      { name: 'Length', values: Array.from({ length: 10 }, (_none, index) => `L${String(index)}`) },
      { name: 'Width', values: Array.from({ length: 10 }, (_none, index) => `W${String(index)}`) },
    ]);
    const [red, blue, green] = shelf.variants;
    const [one, two, three] = sheet.variants;
    if (!red || !blue || !green || !one || !two || !three) throw new Error('A product was created without its sizes');
    await countStock(setup, [
      { variantId: red.id, quantity: 0 },
      { variantId: blue.id, quantity: 2, lowQuantity: 5 },
      { variantId: green.id, quantity: 40, price: 900 },
      ...[one, two, three].map(({ id }) => ({ variantId: id, quantity: 10, lowQuantity: 3 })),
    ]);
    await countStock(
      setup,
      firstPart.variants.map(({ id }) => ({ variantId: id, quantity: 10 })),
    );
    await setup.context().close();
  }, 240_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    if (storeId !== '') await archiveStore(cleanup, storeId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await openStore();
  }, 60_000);

  afterEach(async () => {
    await page.unrouteAll({ behavior: 'wait' });
    await page.context().close();
  });

  const open = async (path: string, testId: string): Promise<void> => {
    await page.goto(`${DASHBOARD_URL}${path}`, { waitUntil: 'domcontentloaded' });
    await page.getByTestId(testId).waitFor();
  };
  const openStock = (query = '') => open(`/inventory${query}`, INVENTORY_STOCK_PAGE_TEST_ID);

  const shootBoth = async (name: string): Promise<boolean> => {
    let overflows = false;
    for (const [size, viewport] of Object.entries({ desktop: DESKTOP, phone: PHONE })) {
      await page.setViewportSize(viewport);
      overflows = overflows || (await overflowsSideways(page));
      await page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/inventory-${name}-${size}.png` });
    }
    await page.setViewportSize(DESKTOP);
    return overflows;
  };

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
      const addOverflows = await shootBoth(`add-${language}`);
      await panel.getByRole('button', { name: words.add, exact: true }).click();
      await panel.waitFor({ state: 'detached' });

      await openStock(`?q=${encodeURIComponent(title)}`);
      const row = variantRow(page, small);
      await row.getByRole('button', { name: words.adjust }).click();
      const dialog = page.getByTestId('inventory-dialog');
      await dialog.getByLabel(words.units, { exact: true }).fill('3');
      await dialog.getByLabel(words.note).fill('Found in the back');
      const adjustOverflows = await shootBoth(`adjust-${language}`);
      await dialog.getByRole('button', { name: words.save, exact: true }).click();
      await dialog.waitFor({ state: 'detached' });
      await row.getByText('15', { exact: true }).first().waitFor();
      const listOverflows = await shootBoth(`list-${language}`);

      await row.getByRole('button', { name: words.more }).click();
      await page.getByRole('menuitem', { name: words.movements }).click();
      await page.getByTestId(INVENTORY_MOVEMENTS_PAGE_TEST_ID).waitFor();
      const movements = shown(page, 'inventory-movement');
      await movements.filter({ hasText: 'Found in the back' }).waitFor();
      const entries = await movements.allInnerTexts();
      const movementsOverflow = await shootBoth(`movements-${language}`);

      expect(entries).toHaveLength(2);
      expect(entries[0]).toContain('+3');
      expect(entries[1]).toContain('+12');
      expect(entries.every((entry) => entry.includes(words.received))).toBe(true);
      expect([addOverflows, adjustOverflows, listOverflows, movementsOverflow]).not.toContain(true);
      await setDisplayLanguage(page, 'en');
    },
    120_000,
  );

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

  const sheetOf = (quantities: readonly [string, string, string]) => {
    const lines = [
      ...firstPart.variants.map(({ id }) => `${id},,11,,`),
      ...sheet.variants.map(({ id }, index) => `${id},,${quantities[index] ?? ''},,`),
    ];
    const text = ['variant_id,sku,quantity,low_quantity,price', ...lines].join('\r\n');
    return { name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') };
  };

  const checkSheet = async (quantities: readonly [string, string, string]) => {
    await openStock('?panel=sheet');
    const panel = page.getByTestId('inventory-sheet');
    await panel.getByLabel('File (Excel or CSV)').setInputFiles(sheetOf(quantities));
    await panel.getByRole('button', { name: 'Check the file' }).click();
    await panel.getByRole('button', { name: 'Save the changes' }).waitFor();
    return panel;
  };

  it('previews a sheet with its left-out rows, goes on after a saved part whose answer was lost, and saves it once', async () => {
    const panel = await checkSheet(['25', '10', '1.000']);
    const preview = await panel.innerText();
    const leftOut = await panel.getByTestId('inventory-sheet-left-out').innerText();
    const overflows = await shootBoth('sheet-preview');

    let savedUnheard = 0;
    await page.route(
      CONFIRM_SHEET,
      async (route) => {
        const answer = (await (await route.fetch()).json()) as { appliedCount: number };
        savedUnheard = answer.appliedCount;
        await route.abort('connectionfailed');
      },
      { times: 1 },
    );
    await panel.getByRole('button', { name: 'Save the changes' }).click();
    await panel.getByRole('alert').getByText('No connection').waitFor();
    await panel.getByRole('button', { name: 'Continue saving' }).click();
    const result = await panel.getByTestId('inventory-sheet-result').innerText();
    await panel.getByRole('button', { name: 'See the stock' }).click();
    await page.getByLabel('Search by product or SKU').fill(`Sheet ${runId}`);
    await variantRow(page, 'One').getByText('25', { exact: true }).first().waitFor();

    expect(savedUnheard).toBe(PART);
    expect(preview).toContain(`${String(PART + 1)} rows will change`);
    expect(preview).toContain('1 row already matches your stock');
    expect(leftOut).toContain('without dots or commas');
    expect(result).toContain(`${String(PART + 1)} changes are now in your stock`);
    expect(overflows).toBe(false);
  });

  it('tells how a sheet ended after its page was left', async () => {
    const panel = await checkSheet(['30', '10', '10']);
    let release = (): void => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route(CONFIRM_SHEET, async (route) => {
      await released;
      await route.continue();
    });

    await panel.getByRole('button', { name: 'Save the changes' }).click();
    await panel.getByText('You can open another page meanwhile').waitFor();
    const whileSaving = await panel.innerText();
    await page.locator('a[href$="/inventory/movements"]').filter({ visible: true }).first().click();
    await page.getByTestId(INVENTORY_MOVEMENTS_PAGE_TEST_ID).waitFor();
    release();

    await page.getByText('now in your stock').first().waitFor();
    expect(whileSaving).not.toContain('Nothing is saved yet');
  });

  it('says the file could not be sent when the storage refuses it', async () => {
    await page.route('**/uploads/**', (route) => route.abort('connectionfailed'));
    await openStock('?panel=sheet');
    const panel = page.getByTestId('inventory-sheet');

    await panel.getByLabel('File (Excel or CSV)').setInputFiles(sheetOf(['1', '1', '1']));
    await panel.getByRole('button', { name: 'Check the file' }).click();

    await panel.getByRole('alert').getByText('The file could not be sent').waitFor();
    expect(await panel.getByRole('button', { name: 'Check the file' }).isEnabled()).toBe(true);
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

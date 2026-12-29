import { INVENTORY_MOVEMENTS_PAGE_TEST_ID, INVENTORY_STOCK_PAGE_TEST_ID } from '@cod/plugin-inventory';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import {
  countStock,
  type CreatedProduct,
  createProduct,
  createStockStore,
  openPage,
  openStore,
  overflowsAfterShots,
  removeStockStore,
  variantRow,
} from './inventory-fixtures';

const runId = Date.now().toString(36);
const SUBDOMAIN = `sheet${runId}`;
const PART = 100;
const CONFIRM_SHEET = '**/inventory/imports/*/confirm';
const tenNamed = (letter: string) => Array.from({ length: 10 }, (_none, index) => `${letter}${String(index)}`);

describe('the stock sheet', () => {
  let browser: Browser;
  let page: Page;
  let storeId = '';
  let sheet: CreatedProduct;
  let firstPart: CreatedProduct;

  beforeAll(async () => {
    browser = await chromium.launch();
    storeId = await createStockStore(browser, SUBDOMAIN);
    const setup = await openStore(browser, SUBDOMAIN);
    sheet = await createProduct(setup, `Sheet ${runId}`, [{ name: 'Model', values: ['One', 'Two', 'Three'] }]);
    firstPart = await createProduct(setup, `Part ${runId}`, [
      { name: 'Length', values: tenNamed('L') },
      { name: 'Width', values: tenNamed('W') },
    ]);
    await countStock(
      setup,
      sheet.variants.map(({ id }) => ({ variantId: id, quantity: 10, lowQuantity: 3 })),
    );
    await countStock(
      setup,
      firstPart.variants.map(({ id }) => ({ variantId: id, quantity: 10 })),
    );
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

  const sheetOf = (quantities: readonly [string, string, string]) => {
    const lines = [
      ...firstPart.variants.map(({ id }) => `${id},,11,,`),
      ...sheet.variants.map(({ id }, index) => `${id},,${quantities[index] ?? ''},,`),
    ];
    const text = ['variant_id,sku,quantity,low_quantity,price', ...lines].join('\r\n');
    return { name: 'stock.csv', mimeType: 'text/csv', buffer: Buffer.from(text, 'utf8') };
  };

  const checkSheet = async (quantities: readonly [string, string, string]) => {
    await openPage(page, '/inventory?panel=sheet', INVENTORY_STOCK_PAGE_TEST_ID);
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
    const overflows = await overflowsAfterShots(page, 'sheet-preview');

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
    await openPage(page, '/inventory?panel=sheet', INVENTORY_STOCK_PAGE_TEST_ID);
    const panel = page.getByTestId('inventory-sheet');

    await panel.getByLabel('File (Excel or CSV)').setInputFiles(sheetOf(['1', '1', '1']));
    await panel.getByRole('button', { name: 'Check the file' }).click();

    await panel.getByRole('alert').getByText('The file could not be sent').waitFor();
    expect(await panel.getByRole('button', { name: 'Check the file' }).isEnabled()).toBe(true);
  });
});

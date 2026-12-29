import {
  EDITOR_PRICE_TEST_ID,
  EDITOR_SAVE_TEST_ID,
  EDITOR_TITLE_TEST_ID,
  PRODUCT_EDITOR_TEST_ID,
  PRODUCT_ROW_TEST_ID,
  PRODUCT_TABS_TEST_ID,
} from '@cod/plugin-catalog';
import {
  PACK_BLOCK_TEST_ID,
  PACK_COMPONENT_ROW_TEST_ID,
  PACK_DISCOUNT_VALUE_TEST_ID,
  PACK_PICKER_OPTION_TEST_ID,
  PACK_PICKER_SEARCH_TEST_ID,
  PACK_PRICE_TEST_ID,
  PACK_SAVE_FIRST_TEST_ID,
  PACK_SAVE_TEST_ID,
} from '@cod/plugin-catalog-packs';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it } from 'vitest';
import { DASHBOARD_URL } from './dashboard-pages';
import { assertNoPageError, loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { countStock, createStockStore, openStore, removeStockStore } from './inventory-fixtures';
import { type ColourPack, createColourPack } from './packs-fixtures';
import { adminApi, byTestId } from './store-switcher-fixtures';

const PRODUCTS_PATH = '/stores/active/products';
const NEW_PRODUCT_PATH = `${PRODUCTS_PATH}/new`;
const EDITED_PRODUCT_URL = /\/stores\/[^/]+\/products\/(\d+)$/;
const runId = Date.now().toString(36);
const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 375, height: 812 };
const TEXTS = {
  en: {
    ...{ soldOut: 'Sold out', follows: 'Follows its products', stopped: 'Orders stopped', stop: 'Stop orders' },
    ...{ nothingChanged: 'Nothing changed: no sold-out product to change. Packs follow their products.' },
    ...{ markSoldOut: 'Mark as sold out', sellWhenOut: 'Accept orders while sold out' },
    whySoldOut: 'Sold out now: a product in this pack is out',
  },
  ar: {
    ...{ soldOut: 'نفدت الكمية', follows: 'تتبع منتجاتها', stopped: 'الطلبات متوقفة', stop: 'إيقاف الطلبات' },
    ...{ nothingChanged: 'لم يتغير شيء: لا يوجد منتج نفدت كميته لتغييره. الحزم تتبع منتجاتها.' },
    ...{ markSoldOut: 'تعيين كنفد من المخزون', sellWhenOut: 'قبول الطلبات عند النفاد' },
    whySoldOut: 'نفدت كميتها الآن: نفد أحد منتجات هذه الحزمة',
  },
} as const;
const SCREENS = [
  { language: 'en', device: 'desktop' },
  { language: 'en', device: 'phone' },
  { language: 'ar', device: 'desktop' },
  { language: 'ar', device: 'phone' },
] as const;

const open = (page: Page, path: string) => page.goto(`${DASHBOARD_URL}${path}`, { waitUntil: 'domcontentloaded' });

/** A physical product of the active store at `price` DZD, created through the catalog API. */
async function createProduct(page: Page, title: string, price: number): Promise<string> {
  const { createCatalogProduct } = await adminApi<{ createCatalogProduct: { product: { id: string } } }>(
    page,
    'mutation ($input: CreateCatalogProductInput!) { createCatalogProduct(input: $input) { product { id } } }',
    { input: { title, status: 'active', price } },
  );
  return createCatalogProduct.product.id;
}

const storedPrice = async (page: Page, id: string): Promise<number> =>
  (
    await adminApi<{ catalogProduct: { price: number } }>(
      page,
      'query ($id: ID!) { catalogProduct(id: $id) { price } }',
      {
        id,
      },
    )
  ).catalogProduct.price;

/** Picks `option` in the labelled select of the pack block. */
async function choose(page: Page, label: string, option: string): Promise<void> {
  await byTestId(page, PACK_BLOCK_TEST_ID).getByLabel(label, { exact: true }).click();
  await page.getByRole('option', { name: option, exact: true }).click();
}

describe('pack editor block', () => {
  let browser: Browser;
  let page: Page;
  const created: string[] = [];

  beforeAll(async () => {
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
  });

  afterEach(async () => {
    // The pack first: a component of a stored pack is still a product the pack names.
    for (const id of created.splice(0).reverse())
      await adminApi(page, 'mutation ($id: ID!) { deleteCatalogProduct(id: $id) }', { id });
    await page.context().close();
  });

  it('owner turns a new product into a 2-component pack and sees the computed price', async () => {
    // Arrange: two components of 1 500 and 2 000 DZD
    created.push(
      await createProduct(page, `Pack shirt ${runId}`, 1500),
      await createProduct(page, `Pack cap ${runId}`, 2000),
    );
    await open(page, NEW_PRODUCT_PATH);
    await byTestId(page, PRODUCT_EDITOR_TEST_ID).waitFor();
    await byTestId(page, PACK_SAVE_FIRST_TEST_ID).waitFor();
    await byTestId(page, EDITOR_TITLE_TEST_ID).fill(`Duo ${runId}`);
    await page.getByLabel('Product type', { exact: true }).click();
    await page.getByRole('option', { name: 'Pack', exact: true }).click();
    await byTestId(page, EDITOR_SAVE_TEST_ID).click();
    await page.waitForURL(EDITED_PRODUCT_URL);
    const packId = EDITED_PRODUCT_URL.exec(page.url())?.[1];
    if (packId === undefined) throw new Error('the editor opened the created pack');
    created.push(packId);

    // Act: 10 % off both components
    await byTestId(page, PACK_BLOCK_TEST_ID).waitFor();
    await choose(page, 'Discount', 'Percentage');
    await byTestId(page, PACK_DISCOUNT_VALUE_TEST_ID).fill('10');
    await byTestId(page, PACK_PICKER_SEARCH_TEST_ID).fill(runId);
    for (const title of [`Pack shirt ${runId}`, `Pack cap ${runId}`])
      await byTestId(page, PACK_PICKER_OPTION_TEST_ID).filter({ hasText: title }).click();
    await expect.poll(() => byTestId(page, PACK_COMPONENT_ROW_TEST_ID).count()).toBe(2);
    await byTestId(page, PACK_SAVE_TEST_ID).click();

    // Assert: (1 500 + 2 000) × 90 % = 3 150, shown and stored
    await expect.poll(() => byTestId(page, PACK_PRICE_TEST_ID).textContent()).toContain('3,150');
    await expect.poll(() => storedPrice(page, packId)).toBe(3150);
    // The editor's own read-only price follows the block's save without a reload (D2249).
    await expect.poll(() => byTestId(page, EDITOR_PRICE_TEST_ID).inputValue()).toBe('3150');
    await assertNoPageError(page);
  });
});

describe('a pack that needs two caps, with one left', () => {
  const subdomain = `packs${runId}`;
  let browser: Browser;
  let page: Page;
  let pack: ColourPack;
  let storeId = '';

  beforeAll(async () => {
    browser = await chromium.launch();
    storeId = await createStockStore(browser, subdomain);
    const setup = await openStore(browser, subdomain);
    pack = await createColourPack(setup, runId);
    await countStock(setup, [{ variantId: pack.capVariantId, quantity: 1 }]);
    await setup.context().close();
  }, 240_000);

  afterAll(async () => {
    if (storeId !== '') await removeStockStore(browser, storeId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await openStore(browser, subdomain);
  });

  afterEach(async () => {
    await page.context().close();
  });

  describe.each(SCREENS)('in $language on a $device', ({ language, device }) => {
    const texts = TEXTS[language];
    const switchOf = (name: string) => page.getByRole('switch', { name, exact: true });
    const isAsWideAsTheScreen = () =>
      page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth);
    const isOnlyRowOfSoldOutTab = async (): Promise<void> => {
      await open(page, PRODUCTS_PATH);
      await byTestId(page, PRODUCT_TABS_TEST_ID).getByRole('tab', { name: texts.soldOut, exact: true }).click();
      const rows = byTestId(page, PRODUCT_ROW_TEST_ID);
      await expect.poll(() => rows.allInnerTexts()).toEqual([expect.stringContaining(pack.title)]);
      const row = await rows.innerText();
      expect(row).toContain(texts.soldOut);
      expect(row).toContain(texts.follows);
      expect(row).not.toContain(texts.stopped);
    };

    beforeEach(async () => {
      await setDisplayLanguage(page, language);
      await page.setViewportSize(device === 'phone' ? PHONE : DESKTOP);
    });

    it('stands in the Sold out tab as following its products, and Stop orders leaves it so', async () => {
      await isOnlyRowOfSoldOutTab();
      expect(await isAsWideAsTheScreen()).toBe(true);

      await page.getByRole('button', { name: texts.stop, exact: true }).click();
      await page.getByText(texts.nothingChanged, { exact: true }).waitFor();

      await isOnlyRowOfSoldOutTab();
      await assertNoPageError(page);
    });

    it('has no switch in its editor to keep selling, which says why it is sold out', async () => {
      await open(page, `${PRODUCTS_PATH}/${pack.capId}`);
      await switchOf(texts.sellWhenOut).waitFor();

      await open(page, `${PRODUCTS_PATH}/${pack.packId}`);
      const why = page.getByText(texts.whySoldOut, { exact: true });
      await why.waitFor();

      expect(await switchOf(texts.markSoldOut).getAttribute('aria-describedby')).toBe(await why.getAttribute('id'));
      expect(await switchOf(texts.sellWhenOut).count()).toBe(0);
      expect(await isAsWideAsTheScreen()).toBe(true);
      await assertNoPageError(page);
    });
  });
});

import { PRODUCT_LIST_TEST_ID } from '@cod/plugin-catalog';
import { type Browser, chromium } from 'playwright-core';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { createManualCollection, deleteCollection } from './collections-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { byTestId } from './store-switcher-fixtures';

const COLLECTION_OPTIONS_OPERATION = 'CatalogCollectionFilterOptions';

describe('product list filters', () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
  });

  it('a filter opens only once its options are loaded, and then keeps open for the choice (issue 645)', async () => {
    const page = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
    await setDisplayLanguage(page, 'en');
    const title = `Late ${Date.now().toString(36)}`;
    const collectionId = await createManualCollection(page, title);
    let release = (): void => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    try {
      await page.route('**/admin-api**', async (route) => {
        if ((route.request().postData() ?? '').includes(COLLECTION_OPTIONS_OPERATION)) await released;
        return route.fallback();
      });
      await page.goto(`${DASHBOARD_URL}/stores/active/products`, { waitUntil: 'domcontentloaded' });
      const filter = byTestId(page, PRODUCT_LIST_TEST_ID).getByRole('combobox').first();
      await filter.waitFor();
      await expect(filter.isDisabled()).resolves.toBe(true);

      release();
      await filter.click();
      await page.getByRole('option', { name: title }).click();

      await expect.poll(() => filter.innerText()).toContain(title);
    } finally {
      release();
      await deleteCollection(page, collectionId);
      await page.context().close();
    }
  });
});

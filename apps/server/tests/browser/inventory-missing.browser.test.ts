import { INVENTORY_MISSING_PAGE_TEST_ID } from '@cod/plugin-inventory';
import {
  INVENTORY_ROUTES,
  LOCATION_ROUTES,
  type LocationView,
  type MissingUnitsPage,
  type MissingUnitsView,
  RETURN_ROUTES,
  type StockListPage,
} from '@cod/shared';
import { type Browser, chromium, type Page } from 'playwright-core';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { carriersApi, removeAccountsNamed } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import type { PlacedOrder } from './dispatch-fixtures';
import {
  API_ORIGIN,
  countStock,
  createProduct,
  DESKTOP,
  openPage,
  overflowsInShot,
  PHONE,
  postStock,
  shown,
} from './inventory-fixtures';
import { dispatchedOrders, parcelEnds, returnIdOf } from './returns-fixtures';
import { adminApi } from './store-switcher-fixtures';

const runId = Date.now().toString(36);
const ACCOUNT = `Missing ${runId}`;
const PRODUCT = `Lamp ${runId}`;
const DEPOT = `Depot ${runId}`;
const SENT = 3;
const ARRIVED = 1;
const NOTE = 'Found in the van';
const WORKER_WAIT = { timeout: 60_000, interval: 1_000 };
const WORDS = {
  en: {
    ...{ settle: 'Settle', outcome: 'Written off', note: 'Note (optional)', save: 'Settle the units' },
    ...{ before: '2 units are missing', after: '1 unit is missing', changed: 'has changed', done: 'Units settled' },
    location: null,
  },
  ar: {
    ...{ settle: 'تسوية', outcome: 'عادت إلى المخزون', note: 'ملاحظة (اختيارية)', save: 'تسوية الوحدات' },
    ...{ before: 'وحدتان ناقصتان', after: 'وحدة واحدة ناقصة', changed: 'تغيّر عدد الوحدات' },
    ...{ done: 'تمت تسوية الوحدات', location: 'الموقع' },
  },
} as const;
type Language = keyof typeof WORDS;
const VIEWPORTS = { en: DESKTOP, ar: PHONE } as const;

describe('the missing units page', () => {
  let browser: Browser;
  let page: Page;
  let productId = '';
  let mainId = '';
  let depotId = '';
  const orders: Partial<Record<Language, PlacedOrder>> = {};

  const missingOf = async (from: Page, { id }: PlacedOrder): Promise<MissingUnitsView> => {
    const { items } = await carriersApi<MissingUnitsPage>(from, `${API_ORIGIN}${INVENTORY_ROUTES.missing}?limit=100`);
    const found = items.find(({ order }) => order?.id === id);
    if (found === undefined) throw new Error('The missing units are not listed');
    return found;
  };
  const unitsAt = async (locationId: string): Promise<number | undefined> => {
    const path = `${API_ORIGIN}${INVENTORY_ROUTES.list}?q=${encodeURIComponent(PRODUCT)}`;
    const { items } = await carriersApi<StockListPage>(page, path);
    return items[0]?.variants[0]?.places?.find((place) => place.locationId === locationId)?.quantity;
  };
  const addDepot = async (setup: Page): Promise<void> => {
    const details = { name: DEPOT, kind: 'warehouse', wilayaCode: null, address: null, shipsFromHere: true };
    await postStock(setup, LOCATION_ROUTES.all, details);
    const { locations } = await carriersApi<{ readonly locations: readonly LocationView[] }>(
      setup,
      `${API_ORIGIN}${LOCATION_ROUTES.all}`,
    );
    mainId = locations.find(({ holdsRest }) => holdsRest)?.id ?? '';
    depotId = locations.find(({ name }) => name === DEPOT)?.id ?? '';
  };
  const closeDepot = async (cleanup: Page): Promise<void> => {
    await postStock(cleanup, LOCATION_ROUTES.consolidate, { toLocationId: mainId });
    await postStock(cleanup, LOCATION_ROUTES.close.replace(':id', depotId), {});
  };
  const aColleagueSettlesOne = async (order: PlacedOrder): Promise<void> => {
    const { id, units } = await missingOf(page, order);
    const body = { from: 'missing', outcome: 'damaged', quantity: 1, seen: units };
    await postStock(page, INVENTORY_ROUTES.settleMissing.replace(':id', id), body);
  };

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const product = await createProduct(setup, PRODUCT);
    productId = product.id;
    const variantId = product.variants[0]?.id ?? '';
    await countStock(setup, [{ variantId, quantity: 10, price: 900 }]);
    const items = [{ variantId, quantity: SENT }];
    const buyers = [`Lina ${runId}`, `Karim ${runId}`].map((name) => ({ name, items }));
    const placed = await dispatchedOrders(browser, setup, ACCOUNT, buyers);
    [orders.en, orders.ar] = placed;
    for (const order of placed) {
      await parcelEnds(setup, order, 'return');
      const path = RETURN_ROUTES.process.replace(':id', await returnIdOf(setup, order));
      await carriersApi(setup, `${API_ORIGIN}${path}`, 'POST', {
        products: [{ variantId, totalQuantity: ARRIVED, damageQuantity: 0 }],
      });
      await vi.waitFor(() => missingOf(setup, order), WORKER_WAIT);
    }
    await addDepot(setup);
    await setup.context().close();
  }, 300_000);

  afterAll(async () => {
    const cleanup = await (await browser.newContext()).newPage();
    await loginAsDemoOwner(cleanup, DASHBOARD_URL);
    if (depotId !== '') await closeDepot(cleanup);
    await adminApi(cleanup, 'mutation ($id: ID!) { setCatalogProductStatus(id: $id, status: draft) { id } }', {
      id: productId,
    });
    await removeAccountsNamed(cleanup, runId);
    await browser.close();
  });

  beforeEach(async () => {
    page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
    await loginAsDemoOwner(page, DASHBOARD_URL);
  });

  afterEach(async () => {
    await page.context().close();
  });

  it.each(['en', 'ar'] as const)(
    'settles the one unit a colleague left, after showing the new count and keeping the note and the location (%s)',
    async (language) => {
      const words = WORDS[language];
      const order = orders[language];
      if (order === undefined) throw new Error('No order was sent');
      await setDisplayLanguage(page, language);
      await page.setViewportSize(VIEWPORTS[language]);
      await openPage(page, '/inventory/missing', INVENTORY_MISSING_PAGE_TEST_ID);
      const row = shown(page, 'inventory-missing-units').filter({ hasText: order.orderNumber });
      const before = [await unitsAt(mainId), await unitsAt(depotId)];

      await shown(page, 'inventory-missing-total').filter({ hasText: ACCOUNT }).click();
      await expect.poll(() => new URL(page.url()).searchParams.has('carrier')).toBe(true);
      await row.waitFor();
      const listOverflows = await overflowsInShot(page, `missing-list-${language}`);
      await row.getByRole('button', { name: words.settle }).click();
      const dialog = page.getByTestId('inventory-dialog');
      await dialog.getByRole('status').filter({ hasText: words.before }).waitFor();
      await dialog.getByRole('radio', { name: words.outcome, exact: true }).check();
      if (words.location !== null) {
        await dialog.getByRole('combobox', { name: words.location, exact: true }).click();
        await page.getByRole('option', { name: DEPOT, exact: true }).click();
      }
      await dialog.getByLabel(words.note).fill(NOTE);
      await aColleagueSettlesOne(order);
      await dialog.getByRole('button', { name: words.save, exact: true }).click();
      await dialog.getByRole('alert').filter({ hasText: words.changed }).waitFor();
      await dialog.getByRole('status').filter({ hasText: words.after }).waitFor();
      const noteKept = await dialog.getByLabel(words.note).inputValue();
      const dialogOverflows = await overflowsInShot(page, `missing-changed-${language}`);
      await dialog.getByRole('button', { name: words.save, exact: true }).click();
      await page.getByText(words.done).first().waitFor();
      await row.waitFor({ state: 'detached' });
      const after = [await unitsAt(mainId), await unitsAt(depotId)];

      expect(noteKept).toBe(NOTE);
      expect([listOverflows, dialogOverflows]).toEqual([false, false]);
      expect(before).toEqual([expect.any(Number), 0]);
      expect(after).toEqual([before[0], language === 'ar' ? 1 : 0]);
      await page.setViewportSize(DESKTOP);
      await setDisplayLanguage(page, 'en');
    },
    120_000,
  );

  it('keeps what was written off in its own list, where it can only be put back', async () => {
    const order = orders.en;
    if (order === undefined) throw new Error('No order was sent');
    await openPage(page, '/inventory/missing', INVENTORY_MISSING_PAGE_TEST_ID);

    await page.getByRole('tab', { name: 'Written off' }).click();
    const row = shown(page, 'inventory-missing-units').filter({ hasText: order.orderNumber });
    await row.getByRole('button', { name: WORDS.en.settle }).click();
    const dialog = page.getByTestId('inventory-dialog');
    await dialog.getByRole('status').filter({ hasText: '1 unit is written off' }).waitFor();

    expect(await dialog.getByRole('radio').count()).toBe(2);
  });
});

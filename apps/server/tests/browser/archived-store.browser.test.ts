import { INVENTORY_STOCK_PAGE_TEST_ID } from '@cod/plugin-inventory';
import { type Browser, chromium, type Page, type Response } from 'playwright-core';
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest';
import { carriersApi } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner } from './dashboard-session';
import { placeOrder, storeAndVariant } from './dispatch-fixtures';
import {
  archiveStore,
  byTestId,
  chooseStore,
  createDisposableStore,
  expectSwitcherOn,
  inTestOrHook,
  switchableStores,
} from './store-switcher-fixtures';

const ORIGIN = new URL(DASHBOARD_URL).origin;
const runId = Date.now().toString(36);
const BUYER = `Linked ${runId}`;
const REFUSED_STATUSES: readonly number[] = [401, 403];

const open = (page: Page, path: string) => page.goto(`${DASHBOARD_URL}${path}`, { waitUntil: 'domcontentloaded' });

interface ApiAnswer {
  readonly errors?: readonly { readonly path?: readonly string[]; readonly extensions?: { readonly code?: string } }[];
}

const refusalsOf = async (response: Response): Promise<readonly string[]> => {
  const { pathname } = new URL(response.url());
  if (REFUSED_STATUSES.includes(response.status())) return [`${String(response.status())} ${pathname}`];
  if (!pathname.endsWith('/admin-api')) return [];
  const { errors = [] } = (await response.json()) as ApiAnswer;
  return errors.map(({ path, extensions }) => `${extensions?.code ?? 'error'} ${path?.join('.') ?? pathname}`);
};

describe('a page opened after the active store was archived', () => {
  let browser: Browser;
  let page: Page;
  let orderId = '';
  let customerId = '';

  beforeAll(async () => {
    browser = await chromium.launch();
    const setup = await browser.newPage();
    await loginAsDemoOwner(setup, DASHBOARD_URL);
    const [first] = await switchableStores(setup);
    if (first === undefined) throw new Error('the demo owner has a store');
    await open(setup, `/stores/${first.id}/products`);
    await expectSwitcherOn(setup, first.subdomain);
    const sold = await storeAndVariant(setup, `${ORIGIN}/admin-api`);
    const phone = `+2136${Date.now().toString().slice(-8)}`;
    orderId = (await placeOrder(setup, ORIGIN, { ...sold, name: BUYER, phone, confirm: false })).id;
    customerId = await inTestOrHook(async () => {
      const search = { search: phone };
      const found = await carriersApi<{ items: { id: string }[] }>(setup, `${ORIGIN}/customers/search`, 'POST', search);
      const [buyer] = found.items;
      if (buyer === undefined) throw new Error('The buyer is not a customer yet');
      return buyer.id;
    });
    await setup.context().close();
  }, 120_000);

  afterAll(async () => {
    await browser.close();
  });

  beforeEach(async () => {
    page = await browser.newPage();
  });

  afterEach(async () => {
    await page.context().close();
  });

  const PAGES = [
    {
      name: 'an order',
      pathOf: () => `/cod-orders/${orderId}`,
      shown: () => byTestId(page, 'order-detail-more-actions'),
    },
    {
      name: 'a customer',
      pathOf: () => `/cod-orders/customers/${customerId}`,
      shown: () => page.getByRole('heading', { name: BUYER }),
    },
    { name: 'the stock page', pathOf: () => '/inventory', shown: () => byTestId(page, INVENTORY_STOCK_PAGE_TEST_ID) },
  ];

  it.each(PAGES)('shows $name without one refused request', async ({ pathOf, shown }) => {
    await loginAsDemoOwner(page, DASHBOARD_URL);
    const subdomain = `ar${runId}${String(PAGES.findIndex((one) => one.pathOf === pathOf))}`;
    const store = await createDisposableStore(page, { name: `Archived ${subdomain}`, subdomain, language: 'ar' });
    await open(page, '/home');
    await chooseStore(page, subdomain);
    await expectSwitcherOn(page, subdomain);
    await archiveStore(page, store.id);
    const answers: Promise<readonly string[]>[] = [];
    await page.goto('about:blank');
    page.on('response', (response) => {
      if (response.url().startsWith(ORIGIN) && response.request().resourceType() === 'fetch') {
        answers.push(refusalsOf(response));
      }
    });

    await open(page, pathOf());
    await shown().filter({ visible: true }).first().waitFor();
    await page.waitForLoadState('networkidle');

    expect(answers.length).toBeGreaterThan(0);
    expect((await Promise.all(answers)).flat()).toEqual([]);
  });
});

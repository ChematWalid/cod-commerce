import { INVENTORY_STOCK_PAGE_TEST_ID } from '@cod/plugin-inventory';
import { SHELL_FORBIDDEN_TEST_ID } from '@cod/plugin-merchant-shell';
import { type Browser, chromium, type Page, type Response } from 'playwright-core';
import { afterAll, beforeAll, beforeEach, afterEach, describe, expect, it } from 'vitest';
import { carriersApi } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner } from './dashboard-session';
import { placeOrder, storeAndVariant } from './dispatch-fixtures';
import { everSeen, watchFor } from './shell-nav-fixtures';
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

const refusalsDuring = async (page: Page, visit: () => Promise<void>): Promise<readonly string[]> => {
  const answers: Promise<readonly string[]>[] = [];
  const listen = (response: Response): void => {
    const isApiCall = response.url().startsWith(ORIGIN) && response.request().resourceType() === 'fetch';
    if (isApiCall) answers.push(refusalsOf(response));
  };
  page.on('response', listen);
  await visit();
  await page.waitForLoadState('networkidle');
  page.off('response', listen);
  expect(answers.length).toBeGreaterThan(0);
  return (await Promise.all(answers)).flat();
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
    {
      name: 'the customer list',
      pathOf: () => '/cod-orders/customers',
      shown: () => byTestId(page, 'customers-list'),
    },
    { name: 'the stock page', pathOf: () => '/inventory', shown: () => byTestId(page, INVENTORY_STOCK_PAGE_TEST_ID) },
  ];

  it.each(PAGES)(
    'shows $name as on a usable store, with no extra refusal and no flash of a missing permission',
    async ({ pathOf, shown }) => {
      await loginAsDemoOwner(page, DASHBOARD_URL);
      const subdomain = `ar${runId}${String(PAGES.findIndex((one) => one.pathOf === pathOf))}`;
      const store = await createDisposableStore(page, { name: `Archived ${subdomain}`, subdomain, language: 'ar' });
      await open(page, '/home');
      await chooseStore(page, subdomain);
      await expectSwitcherOn(page, subdomain);
      await archiveStore(page, store.id);
      await page.goto('about:blank');
      await watchFor(page, SHELL_FORBIDDEN_TEST_ID);
      const isShown = () => shown().filter({ visible: true }).first().waitFor();

      const afterArchiving = await refusalsDuring(page, async () => {
        await open(page, pathOf());
        await isShown();
      });
      const hasFlashed = await everSeen(page);
      const onUsableStore = await refusalsDuring(page, async () => {
        await page.reload({ waitUntil: 'domcontentloaded' });
        await isShown();
      });

      expect(afterArchiving.filter((refusal) => !onUsableStore.includes(refusal))).toEqual([]);
      expect(hasFlashed).toBe(false);
    },
  );
});

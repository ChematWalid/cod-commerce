import { type Browser, chromium, type Locator, type Page, type Request } from 'playwright-core';
import { ADD_CONDITION_TEST_ID, COLLECTION_MODE_TEST_ID } from '@cod/plugin-collections-rules';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { DASHBOARD_URL } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import { byTestId } from './store-switcher-fixtures';

const operation = (name: string) => (request: Request) => (request.postData() ?? '').includes(name);
const rest = (path: string) => (request: Request) => new URL(request.url()).pathname.endsWith(path);

interface LateSelect {
  readonly screen: string;
  readonly path: string;
  /** The request that brings the options. */
  readonly brings: (request: Request) => boolean;
  /** What opens the part of the screen that holds the select. */
  readonly reveal?: (page: Page) => Promise<void>;
  readonly select: (page: Page) => Locator;
}

const combobox = (name: string) => (page: Page) => page.getByRole('combobox', { name, exact: true });

const LATE_SELECTS: readonly LateSelect[] = [
  {
    screen: 'the brand of a product',
    path: '/stores/active/products/new',
    brings: operation('CatalogBrandOptions'),
    select: combobox('Brand'),
  },
  {
    screen: 'the role a new one starts from',
    path: '/team/roles',
    brings: operation('RbacBusinessRoles'),
    reveal: (page) => page.getByRole('button', { name: 'New role', exact: true }).click(),
    select: combobox('Start from'),
  },
  {
    screen: 'the wilaya of the orders list',
    path: '/cod-orders',
    brings: rest('/provinces'),
    reveal: (page) => page.getByRole('button', { name: 'More filters' }).click(),
    select: (page) => page.getByRole('dialog').getByRole('combobox', { name: 'Wilaya', exact: true }),
  },
  {
    screen: 'the wilaya of the returns list',
    path: '/tracking/returns',
    brings: rest('/provinces'),
    select: combobox('Wilaya'),
  },
  {
    screen: 'the store of the held orders',
    path: '/cod-orders/spam',
    brings: rest('/spam/summary'),
    select: combobox('Store'),
  },
  {
    screen: 'the field of a collection rule',
    path: '/stores/active/collections/new',
    brings: operation('storeCollectionRuleOptions'),
    reveal: async (page) => {
      await byTestId(page, COLLECTION_MODE_TEST_ID).locator('[data-mode="automatic"]').click();
      await byTestId(page, ADD_CONDITION_TEST_ID).click();
    },
    select: combobox('Field'),
  },
  {
    screen: 'the employee of a private courier',
    path: '/delivery',
    brings: operation('teamMembers'),
    reveal: async (page) => {
      await page.getByRole('button', { name: 'Add delivery agent' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Private Courier' }).click();
    },
    select: (page) => page.getByRole('dialog').getByRole('combobox', { name: 'Assigned employee' }),
  },
];

/**
 * A select whose options change while it is open closes itself, so none opens before its options are read (issue 687).
 * The bulk edit, the order's assignee and the parcel label take the same guard, without a case here.
 */
describe('a select whose options load late', () => {
  let browser: Browser;

  beforeAll(async () => {
    browser = await chromium.launch();
  });

  afterAll(async () => {
    await browser.close();
  });

  it.each(LATE_SELECTS)('$screen opens only once they are there', async ({ path, brings, reveal, select }) => {
    const page = await (await browser.newContext()).newPage();
    let release = (): void => undefined;
    const released = new Promise<void>((resolve) => {
      release = resolve;
    });
    let held = 0;
    try {
      await loginAsDemoOwner(page, DASHBOARD_URL);
      await setDisplayLanguage(page, 'en');
      await page.route('**/*', async (route) => {
        if (brings(route.request())) {
          held += 1;
          await released;
        }
        return route.fallback();
      });
      await page.goto(`${DASHBOARD_URL}${path}`, { waitUntil: 'domcontentloaded' });
      await reveal?.(page);
      await select(page).waitFor();
      await expect.poll(() => held).toBeGreaterThan(0);
      await expect(select(page).isDisabled()).resolves.toBe(true);

      release();

      await expect.poll(() => select(page).isEnabled()).toBe(true);
      await select(page).click();
      await page.getByRole('option').first().waitFor();
    } finally {
      release();
      await page.context().close();
    }
  });
});

import { randomUUID } from 'node:crypto';
import { INVENTORY_ROUTES } from '@cod/shared';
import type { Browser, Page } from 'playwright-core';
import { carriersApi } from './carriers-fixtures';
import { DASHBOARD_URL, SCREENSHOT_DIR } from './dashboard-pages';
import { loginAsDemoOwner, setDisplayLanguage } from './dashboard-session';
import {
  adminApi,
  archiveStore,
  chooseStore,
  createDisposableStore,
  expectSwitcherOn,
} from './store-switcher-fixtures';

export const API_ORIGIN = new URL(DASHBOARD_URL).origin;

export interface CreatedProduct {
  readonly id: string;
  readonly variants: readonly { readonly id: string; readonly name: string }[];
}

interface OptionGroup {
  readonly name: string;
  readonly values: readonly string[];
}

export async function createProduct(
  page: Page,
  title: string,
  optionGroups: readonly OptionGroup[] = [],
): Promise<CreatedProduct> {
  const { createCatalogProduct } = await adminApi<{ createCatalogProduct: { product: CreatedProduct } }>(
    page,
    `mutation ($input: CreateCatalogProductInput!) {
       createCatalogProduct(input: $input) { product { id variants { id name } } }
     }`,
    { input: { title, status: 'active', price: 2500, ...(optionGroups.length === 0 ? {} : { optionGroups }) } },
  );
  return createCatalogProduct.product;
}

export interface CountedUnits {
  readonly variantId: string;
  readonly quantity: number;
  readonly price?: number;
  readonly lowQuantity?: number;
}

export async function countStock(page: Page, inventories: readonly CountedUnits[]): Promise<void> {
  const status = await page.evaluate(
    async ([url, body, key]) => {
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': key,
          'vendure-token': localStorage.getItem('vendure-selected-channel-token') ?? '',
        },
        body,
      });
      return response.status;
    },
    [`${API_ORIGIN}${INVENTORY_ROUTES.batch}`, JSON.stringify({ inventories }), randomUUID()] as const,
  );
  if (status !== 200) throw new Error(`Counting the stock answered ${String(status)}`);
}

export const stopOrdersWhenOut = (page: Page, productId: string): Promise<unknown> =>
  carriersApi(page, `${API_ORIGIN}/catalog/products/${productId}`, 'PATCH', {
    settings: { allowOutOfStockOrders: false },
  });

const DESKTOP = { width: 1280, height: 800 };
const PHONE = { width: 390, height: 844 };

async function asDemoOwner(browser: Browser): Promise<Page> {
  const page = await (await browser.newContext({ viewport: DESKTOP })).newPage();
  await loginAsDemoOwner(page, DASHBOARD_URL);
  return page;
}

export async function openStore(browser: Browser, subdomain: string): Promise<Page> {
  const page = await asDemoOwner(browser);
  await setDisplayLanguage(page, 'en');
  await page.goto(`${DASHBOARD_URL}/home`, { waitUntil: 'domcontentloaded' });
  await chooseStore(page, subdomain);
  await expectSwitcherOn(page, subdomain);
  return page;
}

export async function createStockStore(browser: Browser, subdomain: string): Promise<string> {
  const page = await asDemoOwner(browser);
  const { id } = await createDisposableStore(page, { name: `Stock ${subdomain}`, subdomain, language: 'ar' });
  await page.context().close();
  return id;
}

export async function removeStockStore(browser: Browser, storeId: string): Promise<void> {
  const page = await asDemoOwner(browser);
  await archiveStore(page, storeId);
  await page.context().close();
}

export async function openPage(page: Page, path: string, testId: string): Promise<void> {
  await page.goto(`${DASHBOARD_URL}${path}`, { waitUntil: 'domcontentloaded' });
  await page.getByTestId(testId).waitFor();
}

export async function overflowsAfterShots(page: Page, name: string): Promise<boolean> {
  let overflows = false;
  for (const [size, viewport] of Object.entries({ desktop: DESKTOP, phone: PHONE })) {
    await page.setViewportSize(viewport);
    const isTooWide = await page.evaluate(
      () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
    );
    overflows = overflows || isTooWide;
    await page.screenshot({ animations: 'disabled', path: `${SCREENSHOT_DIR}/inventory-${name}-${size}.png` });
  }
  await page.setViewportSize(DESKTOP);
  return overflows;
}

export const shown = (page: Page, testId: string) => page.getByTestId(testId).filter({ visible: true });
export const variantRow = (page: Page, name: string) => shown(page, 'inventory-variant').filter({ hasText: name });

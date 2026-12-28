import { randomUUID } from 'node:crypto';
import { INVENTORY_ROUTES } from '@cod/shared';
import type { Page } from 'playwright-core';
import { carriersApi } from './carriers-fixtures';
import { DASHBOARD_URL } from './dashboard-pages';
import { adminApi } from './store-switcher-fixtures';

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

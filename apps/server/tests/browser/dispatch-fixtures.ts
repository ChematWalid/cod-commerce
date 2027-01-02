import { randomUUID } from 'node:crypto';
import type { PackedUnits } from '@cod/shared';
import type { Page } from 'playwright-core';
import { carriersApi } from './carriers-fixtures';

/** The commune of Alger Centre, which every delivery fee group of the demo seed prices. */
const BUYER = {
  phone: '+213555123456',
  wilayaCode: '16',
  communeOns: '1601',
  address: '1 Rue Didouche',
  deliveryType: 'home',
};

/** Runs a GraphQL query with the signed-in session on its selected store. */
async function query<T>(page: Page, path: string, text: string): Promise<T> {
  const answer = await carriersApi<{ data?: T; errors?: unknown }>(page, path, 'POST', { query: text });
  if (answer.data === undefined || answer.errors !== undefined) throw new Error(JSON.stringify(answer.errors));
  return answer.data;
}

export type OrderedItems = readonly { variantId: string; quantity: number; contents?: readonly PackedUnits[] }[];

export interface PlacedOrder {
  readonly id: string;
  readonly orderNumber: string;
}

export interface PricedOrder extends PlacedOrder {
  readonly total: number;
}

/** The active store's id and one variant it sells. */
export async function storeAndVariant(page: Page, adminApi: string): Promise<{ storeId: string; variantId: string }> {
  const data = await query<{
    switchableStores: { stores: { id: string; channelId: string }[] };
    activeChannel: { id: string };
    catalogProducts: { items: { status: string; type: string; variants: { id: string; isHidden: boolean }[] }[] };
  }>(
    page,
    adminApi,
    `{ activeChannel { id } switchableStores { stores { id channelId } }
       catalogProducts(options: { take: 20 }) { items { status type variants { id isHidden } } } }`,
  );
  const store = data.switchableStores.stores.find(({ channelId }) => channelId === data.activeChannel.id);
  const variant = data.catalogProducts.items
    .filter(({ status, type }) => status.toLowerCase() === 'active' && type !== 'pack')
    .flatMap(({ variants }) => variants)
    .find(({ isHidden }) => !isHidden);
  if (store === undefined || variant === undefined) throw new Error('The demo store has no product to order');
  return { storeId: store.id, variantId: variant.id };
}

/** Places a pending order for `name` in the active store (one `variantId`, or `items`), and confirms it when asked. */
export async function placeOrder(
  page: Page,
  origin: string,
  input: {
    storeId: string;
    variantId: string;
    items?: OrderedItems | undefined;
    name: string;
    /** The buyer's own number; without it every placed order shares one. */
    phone?: string;
    confirm: boolean;
  },
): Promise<PricedOrder> {
  const { storeId, variantId, name, phone = BUYER.phone, confirm } = input;
  const body = {
    storeId,
    orderClient: { ...BUYER, name, phone },
    orderItems: input.items ?? [{ variantId, quantity: 1 }],
  };
  const { total } = await carriersApi<{ total: number }>(page, `${origin}/orders/quote`, 'POST', body);
  const placed = await page.evaluate(
    async ([url, payload, key]) => {
      const response = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          'content-type': 'application/json',
          'idempotency-key': key,
          'vendure-token': localStorage.getItem('vendure-selected-channel-token') ?? '',
        },
        body: payload,
      });
      if (!response.ok) throw new Error(`Create order answered ${String(response.status)}: ${await response.text()}`);
      return (await response.json()) as { id: string; orderNumber: string };
    },
    [`${origin}/orders`, JSON.stringify({ ...body, expectedTotal: total }), randomUUID()] as const,
  );
  if (confirm) await carriersApi(page, `${origin}/orders/confirm/${placed.id}`, 'POST', {});
  return { ...placed, total };
}

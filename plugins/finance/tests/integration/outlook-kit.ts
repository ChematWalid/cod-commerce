import { randomUUID } from 'node:crypto';
import { IDEMPOTENCY_KEY_HEADER, INVENTORY_ROUTES } from '@cod/shared';
import { expect } from 'vitest';
import type { financeApiKit } from './finance-api-kit';

export function stockedKit({ store }: Pick<ReturnType<typeof financeApiKit>, 'store'>) {
  return async (title: string, quantity: number, price?: number): Promise<void> => {
    const made = await store().rest('POST', '/catalog/products', { title, status: 'active', price: 2_500 });
    expect(made.status, made.text).toBe(201);
    const { product } = made.body as { product: { variants: [{ id: string }] } };
    const row = { variantId: product.variants[0].id, quantity, ...(price === undefined ? {} : { price }) };
    const body = new TextEncoder().encode(JSON.stringify({ inventories: [row] }));
    const headers = { 'Content-Type': 'application/json', [IDEMPOTENCY_KEY_HEADER]: randomUUID() };
    const counted = await store().restRaw('POST', INVENTORY_ROUTES.batch, body, headers);
    expect(counted.status, new TextDecoder().decode(counted.bytes)).toBe(200);
  };
}

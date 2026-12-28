import { expect } from 'vitest';
import type { dispatchKit } from '../../../carriers/tests/integration/dispatch-kit';

interface SaleView {
  readonly soldOut: boolean;
  readonly countedFromStock: boolean;
  readonly variants: readonly { readonly id: string; readonly soldOut: boolean }[];
}

export function soldOutKit(kit: ReturnType<typeof dispatchKit>) {
  const newsOf = async (productId: string): Promise<number> => {
    const [row] = await kit
      .api()
      .sql<{ n: number }>(
        `SELECT count(*)::int AS n FROM outbox_event WHERE topic = 'product.changed' AND "aggregateId" = $1`,
        [productId],
      );
    return row?.n ?? 0;
  };

  const toldBy = async (productId: string, change: () => Promise<unknown>): Promise<number> => {
    const before = await newsOf(productId);
    await change();
    return (await newsOf(productId)) - before;
  };

  const viewOf = async (productId: string): Promise<SaleView> => {
    const answer = await kit.api().rest('GET', `/catalog/products/${productId}`);
    expect(answer.status, answer.text).toBe(200);
    return answer.body as unknown as SaleView;
  };

  const inSoldOutTab = async (productId: string): Promise<boolean> => {
    const answer = await kit.api().rest('GET', '/catalog/products?tab=sold-out&take=100');
    expect(answer.status, answer.text).toBe(200);
    return (answer.body['items'] as { id: string }[]).some(({ id }) => id === productId);
  };

  const save = async (productId: string, change: object): Promise<void> => {
    const answer = await kit.api().rest('PATCH', `/catalog/products/${productId}`, change);
    expect(answer.status, answer.text).toBe(200);
  };

  const ordersOf = async (productId: string, action: 'stop' | 'resume'): Promise<void> => {
    const body = { productIds: [productId] };
    const answer = await kit.api().rest('POST', `/catalog/sold-out-products/${action}-orders`, body);
    expect(answer.status, answer.text).toBeLessThan(300);
  };

  return { toldBy, viewOf, inSoldOutTab, save, ordersOf };
}

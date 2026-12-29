import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import type { RequestContext, TransactionalConnection } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { OrderStockReader } from '../../infrastructure/order-stock.reader';
import type { VariantStockRules } from '../../infrastructure/vendure/variant-stock-rules';

const BUSINESS = '4100000000000000001';
const scope = new RequestTenantScope({} as RequestContext, toBusinessId(BUSINESS));
const readerOver = (rows: readonly object[]) => {
  const query = vi.fn(() => Promise.resolve(rows));
  const connection = { getRepository: () => ({ query }) } as unknown as TransactionalConnection;
  const rules = { outOfStockThresholdOf: () => Promise.resolve(0) } as unknown as VariantStockRules;
  return { query, reader: new OrderStockReader(connection, rules) };
};

describe('OrderStockReader', () => {
  it('asks nothing for no order', async () => {
    const { query, reader } = readerOver([]);

    expect(await reader.of(scope, [])).toEqual([]);
    expect(query).not.toHaveBeenCalled();
  });

  it("reads within the scope's business, locks nothing and answers ids as text", async () => {
    const { query, reader } = readerOver([
      { codOrderId: '51', variantId: 7, needed: 2, unheld: 2, onShelf: 1, free: 1, isShort: true },
    ]);

    const lines = await reader.of(scope, ['51']);

    const [sql, parameters] = query.mock.calls[0] as unknown as [string, unknown[]];
    expect(lines).toEqual([
      { codOrderId: '51', variantId: '7', available: 1, isShort: true, canLeave: false, sellsWhenOut: false },
    ]);
    expect(parameters).toEqual([BUSINESS, ['51']]);
    expect(sql).not.toMatch(/FOR (UPDATE|SHARE|NO KEY|KEY)/);
  });
});

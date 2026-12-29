import type { StockRowLocks, VariantStockRules } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId, UNFINISHED_ORDER_STATES } from '@cod/shared';
import {
  type ProductVariantService,
  type RequestContext,
  StockLevel,
  type TransactionalConnection,
} from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { openHoldsSql } from '../../infrastructure/open-holds.sql';
import { VendureShelf } from '../../infrastructure/vendure-shelf';

const scope = new RequestTenantScope({} as RequestContext, toBusinessId('7'));

function shelfWith({ owed, follows = true }: { owed?: number; follows?: boolean } = {}) {
  const update = vi.fn().mockResolvedValue({ affected: 1 });
  const updateVariants = vi.fn();
  const query = vi.fn().mockResolvedValue(owed === undefined ? [] : [{ variantId: 42, units: owed }]);
  const repositories = new Map<unknown, object>([[StockLevel, { update, query }]]);
  const connection = { getRepository: (_ctx: unknown, entity: unknown) => repositories.get(entity) };
  const locks = { lockForCounting: () => Promise.resolve(new Map([['42', { trackInventory: 'INHERIT' }]])) };
  const rules = { isCounted: () => Promise.resolve(follows) };
  const shelf = new VendureShelf(
    connection as unknown as TransactionalConnection,
    { update: updateVariants } as unknown as ProductVariantService,
    locks as unknown as StockRowLocks,
    rules as unknown as VariantStockRules,
  );
  return { shelf, query, update, updateVariants };
}

describe("Vendure's shelf", () => {
  it.each([
    ['what the unfinished orders of the business hold, by the rule of the nightly check', 5, 5],
    ['nothing when none waits for it', undefined, 0],
  ])('starts a count holding %s', async (_what, owed, stockAllocated) => {
    const { shelf, query, update } = shelfWith({ owed });

    await shelf.startCounting(scope, '42');

    expect(query.mock.calls).toEqual([
      [openHoldsSql('line."productVariantId" = $3'), ['7', UNFINISHED_ORDER_STATES, '42']],
    ]);
    expect(update).toHaveBeenCalledWith({ productVariantId: '42' }, { stockOnHand: 0, stockAllocated });
  });

  it("starts and stops counting the variant Vendure already has, by the engine's own number", async () => {
    const { shelf, updateVariants } = shelfWith();

    await shelf.startCounting(scope, '42');
    await shelf.stopCounting(scope, '42');

    expect(updateVariants.mock.calls.map(([, changes]) => changes as unknown)).toEqual([
      [{ id: 42, trackInventory: 'TRUE' }],
      [{ id: 42, trackInventory: 'FALSE' }],
    ]);
  });

  it.each([true, false])("asks the server's one rule whether a variant is counted: %s", async (follows) => {
    const { shelf } = shelfWith({ follows });

    expect((await shelf.lock(scope, ['42'])).has('42')).toBe(follows);
  });
});

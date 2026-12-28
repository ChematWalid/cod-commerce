import type { StockRowLocks, VariantStockRules } from '@cod/plugin-order-intake';
import { RequestTenantScope } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import {
  Allocation,
  type ProductVariantService,
  type RequestContext,
  StockLevel,
  type TransactionalConnection,
} from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { VendureShelf } from '../../infrastructure/vendure-shelf';

const scope = new RequestTenantScope({} as RequestContext, toBusinessId('7'));

function shelfWith({ held = [], follows = true }: { held?: readonly number[]; follows?: boolean } = {}) {
  const update = vi.fn().mockResolvedValue({ affected: 1 });
  const updateVariants = vi.fn();
  const repositories = new Map<unknown, object>([
    [Allocation, { query: () => Promise.resolve(held.map((units, line) => ({ lineId: String(line), held: units }))) }],
    [StockLevel, { update }],
  ]);
  const connection = { getRepository: (_ctx: unknown, entity: unknown) => repositories.get(entity) };
  const locks = { lockForCounting: () => Promise.resolve(new Map([['42', { trackInventory: 'INHERIT' }]])) };
  const rules = { isCounted: () => Promise.resolve(follows) };
  const shelf = new VendureShelf(
    connection as unknown as TransactionalConnection,
    { update: updateVariants } as unknown as ProductVariantService,
    locks as unknown as StockRowLocks,
    rules as unknown as VariantStockRules,
  );
  return { shelf, update, updateVariants };
}

describe("Vendure's shelf", () => {
  it('holds what each order line holds, a line that sold more than it held counting as none', async () => {
    const { shelf, update } = shelfWith({ held: [2, -1, 3] });

    await shelf.startCounting(scope, '42');

    expect(update).toHaveBeenCalledWith({ productVariantId: '42' }, { stockOnHand: 0, stockAllocated: 5 });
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

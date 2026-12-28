import {
  ProductVariant,
  type RequestContext,
  StockLevel,
  type StockLevelService,
  type TransactionalConnection,
} from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { StockRowLocks } from '../../infrastructure/vendure/stock-row-locks';

const ctx = {} as RequestContext;

function locksOver(countedIds: readonly string[], countingStartsDuringShareOf: string | null = null) {
  const steps: string[] = [];
  const counted = new Set(countedIds);
  let sharedId = '';
  let lockMode = '';
  const query = {
    select: () => query,
    setLock: (mode: string) => ((lockMode = mode), query),
    where: (_condition: string, { variantId }: { variantId: string }) => ((sharedId = variantId), query),
    orderBy: () => query,
    getMany: () => {
      steps.push(`${lockMode === 'pessimistic_read' ? 'share' : lockMode} ${sharedId}`);
      if (sharedId === countingStartsDuringShareOf) counted.add(sharedId);
      return Promise.resolve([]);
    },
  };
  const addMissingLevel = (_statement: string, [variantId]: readonly string[]) => {
    steps.push(`level ${String(variantId)}`);
    return Promise.resolve([]);
  };
  const connection = {
    getRepository: (_ctx: unknown, entity: unknown) => {
      if (entity === StockLevel) return { createQueryBuilder: () => query, query: addMissingLevel };
      if (entity !== ProductVariant) throw new Error('unexpected table');
      return {
        find: () => {
          steps.push('read variants');
          return Promise.resolve([{ id: 3 }, { id: 20 }]);
        },
      };
    },
  };
  const stockLevels = {
    lockStockLevelsForVariants: (
      _ctx: unknown,
      ids: readonly string[],
      options?: { includeUntrackedVariants: boolean },
    ) => {
      const isLocked = (id: string) => options?.includeUntrackedVariants === true || counted.has(id);
      for (const id of ids.filter(isLocked)) steps.push(`full ${id}`);
      return Promise.resolve();
    },
  };
  const locks = new StockRowLocks(
    connection as unknown as TransactionalConnection,
    stockLevels as unknown as StockLevelService,
  );
  return { locks, steps };
}

describe('StockRowLocks', () => {
  it('shares the rows of uncounted variants, in ascending variant id and once each', async () => {
    const { locks, steps } = locksOver([]);

    await locks.lockForOrder(ctx, ['20', '3', '20']);

    expect(steps).toEqual(['level 3', 'share 3', 'level 20', 'share 20', 'read variants']);
  });

  it('takes the full lock of a counted variant before sharing its row, so two orders never upgrade against each other', async () => {
    const { locks, steps } = locksOver(['3']);

    await locks.lockForOrder(ctx, ['3']);

    expect(steps.slice(0, 2)).toEqual(['level 3', 'full 3']);
  });

  it('takes the full lock when counting started while the shared one was waited for', async () => {
    const { locks, steps } = locksOver([], '3');

    await locks.lockForOrder(ctx, ['3', '20']);

    expect(steps).toEqual(['level 3', 'share 3', 'full 3', 'level 20', 'share 20', 'read variants']);
  });

  it('takes the full lock of every variant for the start of counting, in the same order', async () => {
    const { locks, steps } = locksOver([]);

    await locks.lockForCounting(ctx, ['20', '3']);

    expect(steps).toEqual(['level 3', 'full 3', 'level 20', 'full 20', 'read variants']);
  });

  it('answers the variants as they are once every row is locked', async () => {
    const { locks } = locksOver([]);

    const variants = await locks.lockForOrder(ctx, ['20', '3']);

    expect([...variants]).toEqual([
      ['3', { id: 3 }],
      ['20', { id: 20 }],
    ]);
  });
});

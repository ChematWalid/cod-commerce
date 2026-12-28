import {
  type ProductVariantService,
  type RequestContext,
  StockLevel,
  type StockLevelService,
  type TransactionalConnection,
} from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { StockRowLocks } from '../../infrastructure/vendure/stock-row-locks';

const ctx = {} as RequestContext;

const UNLIMITED = Number.MAX_SAFE_INTEGER;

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
  const runStatement = (statement: string, [variantId]: readonly string[] = []) => {
    steps.push(variantId === undefined ? statement : `level ${variantId}`);
    return Promise.resolve([]);
  };
  const connection = {
    getRepository: (_ctx: unknown, entity: unknown) =>
      entity === StockLevel
        ? { createQueryBuilder: () => query, query: runStatement }
        : { find: () => Promise.resolve([{ id: 3 }, { id: 20 }]) },
  };
  const stockLevels = {
    lockStockLevelsForVariants: (_ctx: unknown, [id]: readonly string[]) => {
      steps.push(`full ${String(id)}`);
      return Promise.resolve();
    },
  };
  const variants = {
    getSaleableStockLevel: (_ctx: unknown, { id }: { id: number }) =>
      Promise.resolve(counted.has(String(id)) ? 0 : UNLIMITED),
  };
  const locks = new StockRowLocks(
    connection as unknown as TransactionalConnection,
    stockLevels as unknown as StockLevelService,
    variants as unknown as ProductVariantService,
  );
  return { locks, steps };
}

const sharedStepsOf = (id: string) => [
  `level ${id}`,
  'SAVEPOINT shared_stock_lock',
  `share ${id}`,
  'RELEASE SAVEPOINT shared_stock_lock',
];

describe('StockRowLocks', () => {
  it('shares the rows of uncounted variants, in ascending variant id and once each', async () => {
    const { locks, steps } = locksOver([]);

    await locks.lockForOrder(ctx, ['20', '3', '20']);

    expect(steps).toEqual([...sharedStepsOf('3'), ...sharedStepsOf('20')]);
  });

  it('takes only the full lock of a counted variant', async () => {
    const { locks, steps } = locksOver(['3']);

    await locks.lockForOrder(ctx, ['3']);

    expect(steps).toEqual(['level 3', 'full 3']);
  });

  it('gives the shared lock back before the full one when counting started while it waited', async () => {
    const { locks, steps } = locksOver([], '3');

    await locks.lockForOrder(ctx, ['3', '20']);

    expect(steps).toEqual([
      'level 3',
      'SAVEPOINT shared_stock_lock',
      'share 3',
      'ROLLBACK TO SAVEPOINT shared_stock_lock',
      'full 3',
      ...sharedStepsOf('20'),
    ]);
  });

  it('takes the full lock of every variant for the start of counting, in the same order', async () => {
    const { locks, steps } = locksOver([]);

    await locks.lockForCounting(ctx, ['20', '3']);

    expect(steps).toEqual(['level 3', 'full 3', 'level 20', 'full 20']);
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

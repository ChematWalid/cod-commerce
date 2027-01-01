import {
  type GlobalSettingsService,
  type RequestContext,
  StockLevel,
  type StockLevelService,
  type TransactionalConnection,
} from '@vendure/core';
import { describe, expect, it } from 'vitest';
import { StockRowLocks } from '../../infrastructure/vendure/stock-row-locks';
import { VariantStockRules } from '../../infrastructure/vendure/variant-stock-rules';

const ctx = {} as RequestContext;

function locksOver(countedIds: readonly string[], countingStartsBeforeQueueOf: string | null = null) {
  const steps: string[] = [];
  const counted = new Set(countedIds);
  const runStatement = (statement: string, [variantId = '']: readonly string[]) => {
    if (statement.includes('INSERT INTO stock_level')) steps.push(`level ${variantId}`);
    else steps.push(`${statement.includes('_shared') ? 'order' : 'counting'} queue ${variantId}`);
    if (variantId === countingStartsBeforeQueueOf) counted.add(variantId);
    return Promise.resolve([]);
  };
  const connection = {
    getRepository: (_ctx: unknown, entity: unknown) =>
      entity === StockLevel
        ? { query: runStatement }
        : {
            findOne: ({ where: { id } }: { where: { id: string } }) => {
              steps.push(`read ${id}`);
              return Promise.resolve({ id: Number(id), trackInventory: counted.has(id) ? 'TRUE' : 'FALSE' });
            },
          },
  };
  const stockLevels = {
    lockStockLevelsForVariants: (_ctx: unknown, [id]: readonly string[]) => {
      steps.push(`row ${String(id)}`);
      return Promise.resolve();
    },
  };
  const locks = new StockRowLocks(
    connection as unknown as TransactionalConnection,
    stockLevels as unknown as StockLevelService,
    new VariantStockRules({} as GlobalSettingsService),
  );
  return { locks, steps };
}

describe('StockRowLocks', () => {
  it('queues an order by ascending variant id, once each, and locks no row of an uncounted variant', async () => {
    const { locks, steps } = locksOver([]);

    await locks.lockForOrder(ctx, ['20', '3', '20']);

    expect(steps).toEqual(['order queue 3', 'read 3', 'order queue 20', 'read 20']);
  });

  it('locks the row of a counted variant before it queues for the next one', async () => {
    const { locks, steps } = locksOver(['3', '20']);

    await locks.lockForOrder(ctx, ['20', '3']);

    expect(steps).toEqual(['order queue 3', 'read 3', 'row 3', 'order queue 20', 'read 20', 'row 20']);
  });

  it('sees that counting started while the order queued', async () => {
    const { locks, steps } = locksOver([], '3');

    const variants = await locks.lockForOrder(ctx, ['3']);

    expect(steps).toEqual(['order queue 3', 'read 3', 'row 3']);
    expect(variants.get('3')).toMatchObject({ trackInventory: 'TRUE' });
  });

  it('queues counting alone, with a row to write even for a variant that had none', async () => {
    const { locks, steps } = locksOver([]);

    await locks.lockForCounting(ctx, ['20', '3']);

    expect(steps).toEqual([
      'counting queue 3',
      'level 3',
      'row 3',
      'read 3',
      'counting queue 20',
      'level 20',
      'row 20',
      'read 20',
    ]);
  });
});

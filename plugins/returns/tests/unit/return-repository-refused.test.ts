import type { TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { toSnowflake } from '@cod/shared';
import { beforeEach, describe, expect, it } from 'vitest';
import { ReturnRecordItemEntity } from '../../infrastructure/return-record-item.entity';
import { ReturnRecordLineEntity } from '../../infrastructure/return-record-line.entity';
import { ReturnRepository } from '../../infrastructure/return.repository';
import { TX } from './corrected-returns-world';

type Row = Record<string, unknown>;
const matches = (row: Row, where: Row): boolean => Object.entries(where).every(([key, value]) => row[key] === value);

const itemOf = (id: string, variantId: string, componentId: string | null = null) => ({
  ...{ id, returnId: '1', itemId: componentId === null ? id : '100', componentId, variantId, refusedQuantity: 1 },
});
const chosenLine = (returnId: string, variantId: string) => ({ returnId, variantId, isPaidFirst: true });

describe('the refused count of a return', () => {
  let items: Row[];
  let lines: Row[];
  let returns: ReturnRepository;

  beforeEach(() => {
    items = [itemOf('101', '7'), itemOf('102', '8', '500')];
    lines = [chosenLine('1', '7'), chosenLine('1', '8'), chosenLine('2', '7')];
    const tableOf = (rows: () => Row[]) => ({
      find: (_tx: unknown, { where }: { where: Row }) => Promise.resolve(rows().filter((row) => matches(row, where))),
      update: (_tx: unknown, where: Row, patch: Row) => {
        const found = rows().filter((row) => matches(row, where));
        for (const row of found) Object.assign(row, patch);
        return Promise.resolve(found.length);
      },
    });
    const factory = {
      for: (entity: unknown) => {
        if (entity === ReturnRecordItemEntity) return tableOf(() => items);
        return tableOf(() => (entity === ReturnRecordLineEntity ? lines : []));
      },
    } as unknown as TenantRepositoryFactory;
    returns = new ReturnRepository(factory, { next: () => toSnowflake('900') });
  });

  const chosen = () => lines.map(({ isPaidFirst }) => isPaidFirst);
  const mark = (unitId: string, refusedQuantity: number) =>
    returns.markRefused(TX, { returnId: '1', unitId, refusedQuantity });

  it('forgets which kind arrived first once it changes, for that return and product only', async () => {
    await mark('101', 0);

    expect(items.map(({ refusedQuantity }) => refusedQuantity)).toEqual([0, 1]);
    expect(chosen()).toEqual([false, true, true]);
  });

  it('knows a product of a pack by its own id', async () => {
    await mark('500', 2);

    expect(items.map(({ refusedQuantity }) => refusedQuantity)).toEqual([1, 2]);
    expect(chosen()).toEqual([true, false, true]);
  });

  it('keeps what staff said while it stays the same, as when only the cash is corrected', async () => {
    await mark('101', 1);

    expect(chosen()).toEqual([true, true, true]);
  });

  it('is refused for units the return never expected', async () => {
    await expect(mark('999', 1)).rejects.toThrow('expects no units 999');
  });
});

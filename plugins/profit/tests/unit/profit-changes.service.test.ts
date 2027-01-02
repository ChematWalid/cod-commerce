import { toBusinessId, toSnowflake } from '@cod/shared';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { ProfitChangesService } from '../../application/profit-changes.service';
import type { ToldChange } from '../../domain/told-change';

const SCOPE = { businessId: toBusinessId('9') };
const DECEMBER = { from: '2026-12-01', to: '2026-12-31' };
const WINDOW = { limit: 20 };
const TOLD_AT = new Date('2027-01-05T10:00:00Z');
const common = {
  ...{ day: '2026-12-10', storeId: '7', codOrderId: null, expenseId: null, adSpendId: null, rateId: null },
};
const told: Omit<ToldChange, 'kind'> = { ...common, id: '77', occurredAt: TOLD_AT };
const ROWS: readonly ToldChange[] = [
  { ...told, kind: 'end-corrected', codOrderId: '5' },
  { ...told, kind: 'expense-changed', expenseId: '3' },
];

function desk() {
  const newestFirst = vi.fn(() => Promise.resolve({ rows: ROWS, next: null }));
  const namesOf = vi.fn(() => Promise.resolve(new Map([['3', 'Rent of Ali']])));
  const service = new ProfitChangesService({
    changes: { count: () => Promise.resolve(ROWS.length), newestFirst },
    orders: { numbersOf: () => Promise.resolve(new Map([['5', '#1005']])) },
    expenses: { namesOf },
    stores: { has: (_scope, storeId) => Promise.resolve(storeId === '7') },
    signals: { measured: (_view, _scope, work) => work() },
  });
  return { service, newestFirst, namesOf };
}

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'], now: TOLD_AT });
});
afterEach(() => {
  vi.useRealTimers();
});

it('names the order and the cost of a change, and when it was told', async () => {
  const { service } = desk();

  const { rows } = await service.list(SCOPE, DECEMBER, WINDOW, { seesExpenses: true });

  expect(rows).toEqual([
    {
      ...{ ...common, kind: 'end-corrected', codOrderId: '5', orderNumber: '#1005' },
      recordedAt: '2027-01-05T10:00:00.000Z',
    },
    {
      ...{ ...common, kind: 'expense-changed', expenseId: '3', expenseName: 'Rent of Ali', orderNumber: null },
      recordedAt: '2027-01-05T10:00:00.000Z',
    },
  ]);
});

it('neither names nor looks up a cost for who may not see costs', async () => {
  const { service, namesOf, newestFirst } = desk();

  const { rows } = await service.list(SCOPE, DECEMBER, WINDOW, { seesExpenses: false });

  expect(newestFirst).toHaveBeenCalledWith(SCOPE, expect.anything(), WINDOW, { seesExpenses: false });
  expect(JSON.stringify(rows)).not.toMatch(/expenseName|Rent/);
  expect(namesOf).not.toHaveBeenCalled();
});

it('is empty while the range runs', async () => {
  const { service, newestFirst } = desk();

  expect(await service.list(SCOPE, { from: '2027-01-01', to: '2027-01-05' }, WINDOW, { seesExpenses: true })).toEqual({
    rows: [],
    next: null,
  });
  expect(newestFirst).not.toHaveBeenCalled();
});

it("of a store that is not the business's own is not found", async () => {
  const query = { ...DECEMBER, storeId: toSnowflake('8') };

  await expect(desk().service.list(SCOPE, query, WINDOW, { seesExpenses: true })).rejects.toMatchObject({
    code: 'finance.store-not-found',
  });
});

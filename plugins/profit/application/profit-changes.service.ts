import type { ProfitChangeView, ProfitRangeQuery, TenantScope } from '@cod/shared';
import type { ToldChange } from '../domain/told-change';
import type { ChangePorts, ChangePosition, ChangeWindow, NamesById, ReportSight } from './report-ports';
import { isOver, ownRangeOf } from './report-range';

export interface ListedChanges {
  readonly rows: readonly ProfitChangeView[];
  readonly next: ChangePosition | null;
}

const NO_NAMES: NamesById = new Map();
const idsIn = (rows: readonly ToldChange[], key: 'codOrderId' | 'expenseId'): readonly string[] => [
  ...new Set(rows.flatMap((row) => row[key] ?? [])),
];

const viewOf = (told: ToldChange, numbers: NamesById, names: NamesById): ProfitChangeView => {
  const { kind, storeId, day, codOrderId, expenseId, adSpendId, rateId } = told;
  const expenseName = expenseId === null ? undefined : names.get(expenseId);
  return {
    ...{ kind, storeId, day, codOrderId, expenseId, adSpendId, rateId },
    recordedAt: told.occurredAt.toISOString(),
    orderNumber: codOrderId === null ? null : (numbers.get(codOrderId) ?? null),
    ...(typeof expenseName === 'string' && { expenseName }),
  };
};

export class ProfitChangesService {
  constructor(private readonly ports: ChangePorts) {}

  list(
    scope: TenantScope,
    query: ProfitRangeQuery,
    window: ChangeWindow,
    { seesExpenses }: Pick<ReportSight, 'seesExpenses'>,
  ): Promise<ListedChanges> {
    return this.ports.signals.measured('changes', scope, async () => {
      const { changes, orders, expenses, stores } = this.ports;
      const range = await ownRangeOf(stores, scope, query);
      if (!isOver(range)) return { rows: [], next: null };
      const { rows, next } = await changes.newestFirst(scope, range, window);
      const numbers = await orders.numbersOf(scope, idsIn(rows, 'codOrderId'));
      const names = seesExpenses ? await expenses.namesOf(scope, idsIn(rows, 'expenseId')) : NO_NAMES;
      return { rows: rows.map((row) => viewOf(row, numbers, names)), next };
    });
  }
}

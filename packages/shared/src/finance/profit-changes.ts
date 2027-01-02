import { businessDaySql, inRangeSql, type ProfitParameters } from './profit-row';

/** Why a past day of the profit report is no longer what it was when it ended (D6438). */
export const PROFIT_CHANGE_KINDS = [
  'return-reversed',
  'missing-settled',
  'cost-filled',
  'end-corrected',
  'end-told-late',
  'acceptance-changed',
  'return-fee-changed',
  'refund-changed',
  'compensation-changed',
  'collection-told-late',
  'collection-undone',
  'collection-released',
  'owed-back-corrected',
  'expense-changed',
  'order-expense-changed',
  'expense-redefined',
  'salary-changed',
  'some-cost-changed',
  'ad-spend-changed',
  'rate-changed',
] as const;
export type ProfitChangeKind = (typeof PROFIT_CHANGE_KINDS)[number];

/** The changes of costs, salaries among them, that read {@link SOME_COST_CHANGED} to who may not see costs. */
export const COST_CHANGE_KINDS = [
  'expense-changed',
  'order-expense-changed',
  'expense-redefined',
  'salary-changed',
] as const satisfies readonly ProfitChangeKind[];

/** What tells that a cost changed, and neither which one nor that it is a salary. */
export const SOME_COST_CHANGED: ProfitChangeKind = 'some-cost-changed';

/** The SQL of each column of a change; `at` is the instant whose day changed, and `recordedAt` when that was told. */
export interface ProfitChangeColumns {
  readonly kind: ProfitChangeKind;
  readonly storeId: string;
  readonly at: string;
  readonly recordedAt: string;
  readonly codOrderId?: string;
  readonly expenseId?: string;
  readonly adSpendId?: string;
  readonly rateId?: string;
}

/** The select list of one change, the same columns and types for every owner, so that their rows can be united. */
export const profitChangeSql = ({
  kind,
  storeId,
  at,
  recordedAt,
  codOrderId = 'NULL',
  expenseId = 'NULL',
  adSpendId = 'NULL',
  rateId = 'NULL',
}: ProfitChangeColumns): string => `SELECT '${kind}'::text AS kind, (${storeId})::bigint AS "storeId",
    ${businessDaySql(at)} AS day, (${recordedAt})::timestamptz AS "recordedAt", (${codOrderId})::bigint AS "codOrderId",
    (${expenseId})::bigint AS "expenseId", (${adSpendId})::bigint AS "adSpendId", (${rateId})::bigint AS "rateId"`;

/** Whether `at` is in the range and `recordedAt` after its end. */
export const changedSinceSql = (
  range: Pick<ProfitParameters, 'from' | 'before'>,
  { at, recordedAt }: Pick<ProfitChangeColumns, 'at' | 'recordedAt'>,
): string => `(${inRangeSql(range, at)} AND ${recordedAt} >= ${range.before})`;

export interface OrderChanges {
  readonly kind: ProfitChangeKind;
  /** A query of what was told of orders: `storeId`, `codOrderId`, the instants it moved (`days`), `recordedAt`, and whether it changes what the returns of its order gave back (`movesReturns`). */
  readonly causes: string;
  /** A query of the processed returns of a business: `storeId`, `codOrderId`, `processedAt`. */
  readonly processedReturns: string;
}

/** The changes of a range that were told of orders after its end: one for each instant moved, also those at which a return of the order was processed (D6438). */
export const orderChangesSql = (
  range: Pick<ProfitParameters, 'from' | 'before'>,
  { kind, causes, processedReturns }: OrderChanges,
): string => {
  const movedAt = (at: string, moves: string): string => {
    const changed = { at, recordedAt: 'cause."recordedAt"' };
    return `
  ${profitChangeSql({ kind, storeId: 'cause."storeId"', codOrderId: 'cause."codOrderId"', ...changed })}
  FROM (${causes}) cause
  ${moves} AND ${changedSinceSql(range, changed)}`;
  };
  const moved = [
    movedAt('moved.at', 'CROSS JOIN LATERAL unnest(cause.days) AS moved (at) WHERE TRUE'),
    movedAt(
      'processed."processedAt"',
      `JOIN (${processedReturns}) processed ON processed."storeId" = cause."storeId"
    AND processed."codOrderId" = cause."codOrderId"
  WHERE cause."movesReturns"`,
    ),
  ].join('\n  UNION');
  return `(${moved})`;
};

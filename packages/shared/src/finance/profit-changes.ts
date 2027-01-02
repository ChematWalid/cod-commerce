import { type ProfitParameters, businessDaySql } from './profit-row';

/** Why a past day of the profit report is no longer what it was when it ended (D6438). */
export type ProfitChangeKind = 'return-reversed' | 'missing-settled' | 'cost-filled';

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
  { from, before }: Pick<ProfitParameters, 'from' | 'before'>,
  { at, recordedAt }: Pick<ProfitChangeColumns, 'at' | 'recordedAt'>,
): string => `(${at} >= ${from} AND ${at} < ${before} AND ${recordedAt} >= ${before})`;

import {
  businessDaySql,
  type CarrierChargeKind,
  type DueEntryKind,
  type DueKind,
  inRangeSql,
  type ProfitParameters,
  profitRowSql,
} from '@cod/shared';
import { CORRECTED_ENTRY_SQL } from '../dues/entry-figures.sql';
import { collectionLinesSql } from './collection-lines.sql';

const listed = (values: readonly string[]): string => values.map((value) => `'${value}'`).join(', ');

const RETURN_FEE_KINDS = [
  'return-fee',
  'fee-correction',
  'fee-reversed',
] as const satisfies readonly CarrierChargeKind[];
export const IS_RETURN_FEE = `entry.kind IN (${listed(RETURN_FEE_KINDS)})`;

const returnFeesSql = (parameters: ProfitParameters): string => `
  ${profitRowSql({
    line: 'return-fees',
    ...{ storeId: 'entry."storeId"', codOrderId: 'entry."codOrderId"', day: businessDaySql('entry."occurredAt"') },
    amount: '-entry.amount',
    splitBy: 'ordered',
  })}
  FROM carrier_charge_entry entry
  WHERE entry."businessId" = ${parameters.business} AND ${IS_RETURN_FEE}
    AND ${inRangeSql(parameters, 'entry."occurredAt"')}`;

const COUNTED_DUE_ENTRIES = {
  'buyer-refund': ['payment'],
  'carrier-compensation': ['payment', 'given-back'],
} as const satisfies Record<DueKind, readonly DueEntryKind[]>;

const ENTRY_OR_CORRECTED = 'COALESCE(corrected.kind, entry.kind)';
const HELD = `(CASE entry.kind WHEN 'correction' THEN -entry.amount ELSE entry.amount END)`;

export const countedDueEntriesSql = (kind: DueKind): string => `FROM finance_due_entry entry
  JOIN finance_due due ON due."businessId" = entry."businessId" AND due.id = entry."dueId" AND due.kind = '${kind}'
  ${CORRECTED_ENTRY_SQL}
  WHERE ${ENTRY_OR_CORRECTED} IN (${listed(COUNTED_DUE_ENTRIES[kind])})`;

const dueLinesSql = (
  parameters: ProfitParameters,
  kind: DueKind,
  row: Pick<Parameters<typeof profitRowSql>[0], 'line' | 'amount' | 'splitBy' | 'returnId'>,
): string => `
  ${profitRowSql({
    ...{ storeId: 'due."storeId"', codOrderId: 'due."codOrderId"', day: businessDaySql('entry."occurredAt"') },
    ...row,
  })}
  ${countedDueEntriesSql(kind)} AND entry."businessId" = ${parameters.business}
    AND ${inRangeSql(parameters, 'entry."occurredAt"')}`;

const refundsSql = (parameters: ProfitParameters): string =>
  dueLinesSql(parameters, 'buyer-refund', {
    ...{ line: 'refunds', returnId: 'due."returnId"', splitBy: 'returned' },
    amount: `-${HELD}`,
  });

const compensationSql = (parameters: ProfitParameters): string =>
  dueLinesSql(parameters, 'carrier-compensation', {
    ...{ line: 'compensation', splitBy: 'ordered' },
    amount: `CASE ${ENTRY_OR_CORRECTED} WHEN 'payment' THEN ${HELD} ELSE -${HELD} END`,
  });

/** Profit rows of what carriers kept, billed, never paid or paid for lost parcels, and of what buyers were given back, between two instants. */
export const financeLinesSql = (parameters: ProfitParameters): string =>
  [collectionLinesSql, returnFeesSql, refundsSql, compensationSql]
    .map((linesSql) => linesSql(parameters))
    .join('\n  UNION ALL');

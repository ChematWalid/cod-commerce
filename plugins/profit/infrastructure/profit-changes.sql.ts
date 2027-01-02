import { financeChangesSql } from '@cod/plugin-finance';
import { stockChangesSql } from '@cod/plugin-inventory';
import { acceptanceChangesSql } from '@cod/plugin-order-ops';
import { processedReturnsSql } from '@cod/plugin-returns';
import { endChangesSql } from '@cod/plugin-tracking';
import { COST_CHANGE_KINDS, ofStoreSql, type ProfitParameters, quotedListSql, SOME_COST_CHANGED } from '@cod/shared';
import { PARAMETERS } from './report-parameters';

const withReturns = (parameters: ProfitParameters) => ({
  ...parameters,
  processedReturns: processedReturnsSql(parameters),
});

const SOURCES: readonly ((parameters: ProfitParameters) => string)[] = [
  (parameters) => endChangesSql(withReturns(parameters)),
  (parameters) => acceptanceChangesSql(withReturns(parameters)),
  stockChangesSql,
  financeChangesSql,
];

export const profitChangesSql = (parameters: ProfitParameters): string =>
  SOURCES.map((changesSql) => `(${changesSql(parameters)})`).join('\nUNION ALL\n');

const SEES_EXPENSES = '$5::boolean';
const IS_HIDDEN = `(NOT ${SEES_EXPENSES} AND listed.kind IN (${quotedListSql(COST_CHANGE_KINDS)}))`;
const unlessHidden = (column: string): string =>
  `CASE WHEN NOT ${IS_HIDDEN} THEN listed."${column}" END AS "${column}"`;

const SHOWN_SQL = `
    SELECT CASE WHEN ${IS_HIDDEN} THEN '${SOME_COST_CHANGED}' ELSE listed.kind END AS kind, listed.day,
      listed."recordedAt", listed."codOrderId", listed."adSpendId", listed."rateId",
      ${unlessHidden('storeId')}, ${unlessHidden('expenseId')}
    FROM (${profitChangesSql(PARAMETERS)}) listed
    WHERE ${ofStoreSql(PARAMETERS.store, 'listed')} OR listed."storeId" IS NULL`;

const WHAT = `change.kind, change."storeId"::text, change.day, change."codOrderId"::text, change."expenseId"::text,
  change."adSpendId"::text, change."rateId"::text`;

const TOLD_SQL = `
  SELECT DISTINCT ${WHAT}, date_trunc('milliseconds', change."recordedAt") AS "occurredAt",
    (('x' || left(md5(ROW(${WHAT})::text), 15))::bit(60)::bigint + 1) AS id
  FROM (${SHOWN_SQL}) change`;

export const CHANGE_COUNT_SQL = `SELECT COUNT(*)::int AS changes FROM (${TOLD_SQL}) told`;

const [AFTER, AFTER_ID, LIMIT] = ['$6::timestamptz', '$7::bigint', '$8::int'];

export const NEWEST_CHANGES_SQL = `
  SELECT told.* FROM (${TOLD_SQL}) told
  WHERE ${AFTER} IS NULL OR (told."occurredAt", told.id) < (${AFTER}, ${AFTER_ID})
  ORDER BY told."occurredAt" DESC, told.id DESC
  LIMIT ${LIMIT}`;

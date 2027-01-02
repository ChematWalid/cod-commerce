import { financeChangesSql } from '@cod/plugin-finance';
import { stockChangesSql } from '@cod/plugin-inventory';
import { acceptanceChangesSql } from '@cod/plugin-order-ops';
import { processedReturnsSql } from '@cod/plugin-returns';
import { endChangesSql } from '@cod/plugin-tracking';
import { ofStoreSql, type ProfitParameters } from '@cod/shared';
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

const WHAT = `change.kind, change."storeId"::text, change.day, change."codOrderId"::text, change."expenseId"::text,
  change."adSpendId"::text, change."rateId"::text`;

const TOLD_SQL = `
  SELECT DISTINCT ${WHAT}, date_trunc('milliseconds', change."recordedAt") AS "occurredAt",
    (('x' || left(md5(ROW(${WHAT})::text), 15))::bit(60)::bigint + 1) AS id
  FROM (${profitChangesSql(PARAMETERS)}) change
  WHERE ${ofStoreSql(PARAMETERS.store, 'change')} OR change."storeId" IS NULL`;

export const CHANGE_COUNT_SQL = `SELECT COUNT(*)::int AS changes FROM (${TOLD_SQL}) told`;

const [AFTER, AFTER_ID, LIMIT] = ['$5::timestamptz', '$6::bigint', '$7::int'];

export const NEWEST_CHANGES_SQL = `
  SELECT told.* FROM (${TOLD_SQL}) told
  WHERE ${AFTER} IS NULL OR (told."occurredAt", told.id) < (${AFTER}, ${AFTER_ID})
  ORDER BY told."occurredAt" DESC, told.id DESC
  LIMIT ${LIMIT}`;

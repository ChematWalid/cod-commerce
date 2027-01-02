import { changedSinceSql, profitChangeSql, type ProfitParameters } from '@cod/shared';
import { costedUnitsSql } from './costed-units.sql';

const PROCESSED_AT = 'returned."processedAt"';
const OF_RETURN = { storeId: 'returned."storeId"', codOrderId: 'returned."codOrderId"', at: PROCESSED_AT } as const;
const ofReturn = (table: string): string => `${table}."businessId" = returned."businessId"
    AND ${table}."storeId" = returned."storeId" AND ${table}."returnId" = returned.id`;

const reversedSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({ kind: 'return-reversed', ...OF_RETURN, recordedAt: 'undone.at' })}
  FROM return_record returned
  CROSS JOIN LATERAL (SELECT MAX(goods."reversedAt") AS at FROM goods_back goods WHERE ${ofReturn('goods')}) undone
  WHERE returned."businessId" = ${parameters.business} AND returned.state = 'reversed'
    AND ${changedSinceSql(parameters, { at: PROCESSED_AT, recordedAt: 'undone.at' })}`;

const settledSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({ kind: 'missing-settled', ...OF_RETURN, recordedAt: 'settled."settledAt"' })}
  FROM missing_settlement settled
  JOIN return_record returned ON ${ofReturn('settled')} AND returned.state = 'processed'
  WHERE settled."businessId" = ${parameters.business}
    AND ${changedSinceSql(parameters, { at: PROCESSED_AT, recordedAt: 'settled."settledAt"' })}`;

const FILLED = {
  storeId: 'filled."storeId"',
  codOrderId: 'filled."codOrderId"',
  at: 'filled.at',
  recordedAt: 'filled."costFilledAt"',
} as const;

const filledSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({ kind: 'cost-filled', ...FILLED })}
  FROM (
    SELECT DISTINCT costed."storeId", costed."codOrderId", costed.at, move."costFilledAt"
    FROM (${costedUnitsSql(parameters)}) costed
    JOIN goods_move move ON move."businessId" = ${parameters.business} AND move."storeId" = costed."storeId"
      AND move."codOrderId" = costed."codOrderId" AND move."variantId" = costed."variantId"
    WHERE move."costFilledAt" >= ${parameters.before}
  ) filled`;

/** What changed the cost of goods between two instants after that range ended: returns undone, missing units settled, buy prices filled in (D6438). */
export const stockChangesSql = (parameters: ProfitParameters): string =>
  [reversedSql(parameters), settledSql(parameters), filledSql(parameters)].join('\n  UNION ALL');

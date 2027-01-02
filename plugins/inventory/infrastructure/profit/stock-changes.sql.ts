import { changedSinceSql, profitChangeSql, type ProfitParameters } from '@cod/shared';
import { usedForGoodSql } from '../packaging/packaging-cost.sql';
import { costedUnitsSql } from './costed-units.sql';
import { IS_STOCK_LOST } from './stock-lost.sql';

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

const filledInSql = (table: 'goods_move' | 'goods_out', parameters: ProfitParameters): string => `
    SELECT costed."storeId", costed."codOrderId", costed.at, priced."costFilledAt"
    FROM (${costedUnitsSql(parameters)}) costed
    JOIN ${table} priced ON priced."businessId" = ${parameters.business} AND priced."storeId" = costed."storeId"
      AND priced."codOrderId" = costed."codOrderId" AND priced."variantId" = costed."variantId"
    WHERE priced."costFilledAt" >= ${parameters.before}`;

const filledSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({
    kind: 'cost-filled',
    ...{ storeId: 'filled."storeId"', codOrderId: 'filled."codOrderId"' },
    ...{ at: 'filled.at', recordedAt: 'filled."costFilledAt"' },
  })}
  FROM (${filledInSql('goods_move', parameters)}
    UNION${filledInSql('goods_out', parameters)}
  ) filled`;

const LOST_AT = { at: 'movement."recordedAt"', recordedAt: 'movement."costFilledAt"' } as const;
const filledOnShelfSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({ kind: 'cost-filled', storeId: 'movement."storeId"', ...LOST_AT })}
  FROM inventory_movement movement
  WHERE movement."businessId" = ${parameters.business} AND ${IS_STOCK_LOST} AND ${changedSinceSql(parameters, LOST_AT)}`;

const USED_AT = { at: 'gone.at', recordedAt: 'used."costFilledAt"' } as const;
const filledPackagingSql = (parameters: ProfitParameters): string => `
  ${profitChangeSql({ kind: 'cost-filled', storeId: 'used."storeId"', codOrderId: 'used."codOrderId"', ...USED_AT })}
  ${usedForGoodSql(parameters)} AND used."costFilledAt" >= ${parameters.before}`;

/** What changed the cost of goods and packaging between two instants after that range ended: returns undone, missing units settled, buy prices filled in (D6438). */
export const stockChangesSql = (parameters: ProfitParameters): string =>
  [reversedSql, settledSql, filledSql, filledOnShelfSql, filledPackagingSql]
    .map((changesSql) => changesSql(parameters))
    .join('\n  UNION ALL');

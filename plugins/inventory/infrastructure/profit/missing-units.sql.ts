import { inRangeSql, ofStoreSql, type ProfitStoreParameters } from '@cod/shared';
import { COUNTED_MISSING_JOINS, stillOpenSql } from '../missing-goods.sql';

/** One row, `units`: those missing from the returns processed in a range that nobody settled yet. */
export const missingUnitsSql = ({ business, store, ...range }: ProfitStoreParameters): string => `
  SELECT COALESCE(SUM(goods."missingQty"), 0)::int AS units
  FROM goods_back goods
  ${COUNTED_MISSING_JOINS}
  WHERE goods."businessId" = ${business} AND ${ofStoreSql(store, 'goods')} AND ${stillOpenSql('goods."missingQty"')}
    AND ${inRangeSql(range, 'heard."processedAt"')}`;

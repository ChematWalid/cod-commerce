import { ofStoreSql, PARAMETERS, withinSql } from './report-parameters';

const ofGoodsSql = (alias: string): string =>
  `${alias}."businessId" = goods."businessId" AND ${alias}."storeId" = goods."storeId"`;

export const MISSING_UNITS_SQL = `
  SELECT COALESCE(SUM(goods."missingQty"), 0)::int AS units
  FROM goods_back goods
  JOIN return_record returned ON ${ofGoodsSql('returned')} AND returned.id = goods."returnId"
  JOIN cod_order ordered ON ${ofGoodsSql('ordered')} AND ordered.id = goods."codOrderId"
  WHERE goods."businessId" = ${PARAMETERS.business} AND ${ofStoreSql('goods')}
    AND goods."missingQty" > 0 AND goods."reversedAt" IS NULL AND ordered."lostAt" IS NULL
    AND ${withinSql('returned."processedAt"')}`;

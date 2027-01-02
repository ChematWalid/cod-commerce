import type { ProfitStoreParameters } from '@cod/shared';
import { CAME_BACK, endedInSql, isSaleSql, placedInSql, REACHED_BUYER } from './counted-orders.sql';

/** The orders {@link orderCountsSql} counts in a range, once for each product they hold. */
export const productOrdersSql = ({ from, before, ...owner }: ProfitStoreParameters): string => {
  const [endedIn, placedIn] = [endedInSql({ from, before }), placedInSql({ from, before })];
  return `
  SELECT held."productId", o.id AS "codOrderId", (${endedIn} AND ${REACHED_BUYER}) AS "isDelivered",
    (${endedIn} AND ${CAME_BACK}) AS "isBack", ${placedIn} AS "isPlaced"
  FROM cod_order o
  CROSS JOIN LATERAL (
    SELECT DISTINCT line."productId" FROM cod_order_item line
    WHERE line."businessId" = ${owner.business} AND line."storeId" = o."storeId" AND line."codOrderId" = o.id
  ) held
  WHERE ${isSaleSql(owner)} AND (${endedIn} OR ${placedIn})`;
};

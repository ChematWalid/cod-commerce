import {
  businessDaySql,
  collectedAtSql,
  collectedCashSql,
  paidSplitSql,
  type ProfitParameters,
  profitRowSql,
} from '@cod/shared';
import { orderUnitsWorthSql } from './order-units-worth.sql';

const COLLECTED_AT = collectedAtSql('o');
const PAID = paidSplitSql('o', 'kept.goods');

const KEPT_GOODS = `CASE WHEN SUM(unit."acceptedWorth") > 0
      THEN GREATEST(div((SUM(unit."orderedWorth") - o."discountTotal") * SUM(unit."acceptedWorth"),
        SUM(unit."orderedWorth")), 0)
      ELSE 0 END::bigint`;

const ROW = { storeId: 'sold."storeId"', codOrderId: 'sold.id', day: 'sold.day' } as const;

/** Profit rows of the cash buyers paid between two instants: what was for the goods and what was for their delivery (D6404). */
export const soldGoodsSql = ({ business, from, before }: ProfitParameters): string => `
  WITH sold AS (
    SELECT o."storeId", o.id, ${businessDaySql(COLLECTED_AT)} AS day, ${PAID.goods} AS goods,
      ${PAID.delivery} AS delivery
    FROM cod_order o
    CROSS JOIN LATERAL (
      SELECT ${KEPT_GOODS} AS goods FROM (${orderUnitsWorthSql({ business })}) unit
      WHERE unit."storeId" = o."storeId" AND unit."codOrderId" = o.id
    ) kept
    WHERE o."businessId" = ${business} AND (${collectedCashSql('o')}) > 0
      AND ${COLLECTED_AT} >= ${from} AND ${COLLECTED_AT} < ${before}
  )
  ${profitRowSql({ line: 'goods', ...ROW, amount: 'sold.goods', splitBy: 'accepted' })}
  FROM sold WHERE sold.goods > 0
  UNION ALL
  ${profitRowSql({ line: 'delivery-charged', ...ROW, amount: 'sold.delivery', splitBy: 'ordered' })}
  FROM sold WHERE sold.delivery > 0`;

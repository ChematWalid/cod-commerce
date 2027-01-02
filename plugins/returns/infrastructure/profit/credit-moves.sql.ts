import {
  businessDaySql,
  collectedAtSql,
  creditSplitSql,
  inRangeSql,
  type ProfitParameters,
  profitRowSql,
  reachedBuyerSql,
} from '@cod/shared';
import { creditPaidSql } from './credit-paid.sql';

const COLLECTED_AT = collectedAtSql('o');
const CREDIT = creditSplitSql('o');
const USES_CREDIT = `o."exchangeCredit" > 0 AND ${reachedBuyerSql('o')}`;
const PARCELS = 'SELECT DISTINCT parcel_of."codOrderId" FROM parcel_of';
const FIRST_DELIVERED = `ROW_NUMBER() OVER (PARTITION BY parcel_of."exchangeId" ORDER BY ${COLLECTED_AT}, o.id) = 1`;
const ROW = { storeId: 'used."storeId"', codOrderId: 'used.id', day: 'used.day' } as const;

const parcelsOfExchangesSql = (parameters: ProfitParameters): string => `
    SELECT o.id AS "exchangeId", o.id AS "codOrderId" FROM cod_order o
    WHERE o."businessId" = ${parameters.business} AND ${USES_CREDIT} AND ${inRangeSql(parameters, COLLECTED_AT)}
    UNION
    SELECT parcel_of."exchangeId", linked.id
    FROM parcel_of
    CROSS JOIN LATERAL (
      SELECT sent."foundParcelOfOrderId" AS id FROM cod_order sent
      WHERE sent."businessId" = ${parameters.business} AND sent.id = parcel_of."codOrderId"
        AND sent."foundParcelOfOrderId" IS NOT NULL
      UNION ALL
      SELECT found.id FROM cod_order found
      WHERE found."businessId" = ${parameters.business} AND found."foundParcelOfOrderId" = parcel_of."codOrderId"
    ) linked`;

/** Rows, like those of profit, of the paid credit each exchange delivered between two instants used: taken from the goods it replaced and given to its own goods and delivery; what paid delivery stays collected for no product, so that each line adds up to 0 (D6437). Of the parcels of one exchange that was sent again, only the first delivered used it (ruling 54). */
export const creditMovesSql = (parameters: ProfitParameters): string => `
  WITH RECURSIVE parcel_of AS (
    ${parcelsOfExchangesSql(parameters)}
  ), delivered AS (
    SELECT parcel_of."exchangeId", o.id, ${FIRST_DELIVERED} AS "isFirst"
    FROM parcel_of
    JOIN (${creditPaidSql({ ...parameters, exchanges: PARCELS })}) paid ON paid."codOrderId" = parcel_of."codOrderId"
    JOIN cod_order o ON o."businessId" = ${parameters.business} AND o.id = parcel_of."codOrderId" AND ${USES_CREDIT}
  ), used AS (
    SELECT o."storeId", o.id, ${businessDaySql(COLLECTED_AT)} AS day, ${CREDIT.goods} AS goods,
      ${CREDIT.delivery} AS delivery
    FROM delivered
    JOIN cod_order o ON o."businessId" = ${parameters.business} AND o.id = delivered.id
    WHERE delivered."isFirst" AND delivered.id = delivered."exchangeId"
  )
  ${profitRowSql({ line: 'goods', ...ROW, amount: '-(used.goods + used.delivery)', splitBy: 'replaced' })}
  FROM used
  UNION ALL
  ${profitRowSql({ line: 'goods', ...ROW, amount: 'used.goods', splitBy: 'accepted' })}
  FROM used
  UNION ALL
  ${profitRowSql({ line: 'delivery-charged', ...ROW, amount: 'used.delivery', splitBy: 'ordered' })}
  FROM used
  UNION ALL
  ${profitRowSql({ line: 'goods', ...ROW, amount: 'used.delivery' })}
  FROM used WHERE used.delivery <> 0
  UNION ALL
  ${profitRowSql({ line: 'delivery-charged', ...ROW, amount: '-used.delivery' })}
  FROM used WHERE used.delivery <> 0`;

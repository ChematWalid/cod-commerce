import { firstOrdersSql } from '@cod/plugin-order-intake';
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
const FIRST_DELIVERED = `ROW_NUMBER() OVER (
        PARTITION BY COALESCE(sent."firstId", o.id) ORDER BY ${COLLECTED_AT}, o.id) = 1`;
const ROW = { storeId: 'used."storeId"', codOrderId: 'used.id', day: 'used.day' } as const;

/** Rows, like those of profit, of the paid credit each exchange delivered between two instants used: taken from the goods it replaced and given to its own goods and delivery; what paid delivery stays collected for no product, so that each line adds up to 0 (D6437). Of the parcels of one exchange that was sent again, only the first delivered used it (ruling 54). */
export const creditMovesSql = (parameters: ProfitParameters): string => `
  WITH delivered AS (
    SELECT o.id, ${FIRST_DELIVERED} AS "isFirst"
    FROM cod_order o
    JOIN (${creditPaidSql(parameters)}) paid ON paid."storeId" = o."storeId" AND paid."codOrderId" = o.id
    LEFT JOIN (${firstOrdersSql(parameters.business, 'foundParcelOfOrderId')}) sent ON sent."orderId" = o.id
    WHERE o."businessId" = ${parameters.business} AND o."exchangeCredit" > 0 AND ${reachedBuyerSql('o')}
  ), used AS (
    SELECT o."storeId", o.id, ${businessDaySql(COLLECTED_AT)} AS day, ${CREDIT.goods} AS goods,
      ${CREDIT.delivery} AS delivery
    FROM delivered
    JOIN cod_order o ON o."businessId" = ${parameters.business} AND o.id = delivered.id
    WHERE delivered."isFirst" AND ${inRangeSql(parameters, COLLECTED_AT)}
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

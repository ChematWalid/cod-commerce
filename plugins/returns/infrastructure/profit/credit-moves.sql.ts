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
const ROW = { storeId: 'used."storeId"', codOrderId: 'used.id', day: 'used.day' } as const;

/** Rows, like those of profit, of the paid credit each exchange delivered between two instants used: taken from the goods it replaced and given to its own goods and delivery; what paid delivery stays collected for no product, so that each line adds up to 0 (D6437). */
export const creditMovesSql = (parameters: ProfitParameters): string => `
  WITH used AS (
    SELECT o."storeId", o.id, ${businessDaySql(COLLECTED_AT)} AS day, ${CREDIT.goods} AS goods,
      ${CREDIT.delivery} AS delivery
    FROM cod_order o
    JOIN (${creditPaidSql(parameters)}) paid ON paid."storeId" = o."storeId" AND paid."codOrderId" = o.id
    WHERE o."businessId" = ${parameters.business} AND o."exchangeCredit" > 0 AND ${reachedBuyerSql('o')}
      AND ${inRangeSql(parameters, COLLECTED_AT)}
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

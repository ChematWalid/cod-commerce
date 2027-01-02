import { collectedAtSql, inRangeSql, ofStoreSql, type ProfitStoreParameters, reachedBuyerSql } from '@cod/shared';
import { buyerPlacedSql } from '../buyer-placed';

const REACHED_BUYER = reachedBuyerSql('o');
const CAME_BACK = `(NOT ${REACHED_BUYER} AND o."returnedAt" IS NOT NULL AND o."lostAt" IS NULL)`;
const CONFIRMED = `(o.status NOT IN ('Pending', 'Scheduled')
      AND (o."confirmedAt" IS NOT NULL OR o."dispatchedAt" IS NOT NULL))`;

/** One row: the orders, exchanges left out, that were `delivered` or came back (`cameBack`) in a range, and those buyers `placed` in it, with how many are `confirmed` (D6424, D6442). */
export const orderCountsSql = ({ business, store, ...range }: ProfitStoreParameters): string => {
  const sales = `o."businessId" = ${business} AND ${ofStoreSql(store, 'o')} AND o."exchangeOfOrderId" IS NULL`;
  return `
  SELECT ended.delivered, ended."cameBack", placed.confirmed, placed.placed
  FROM (
    SELECT COUNT(*) FILTER (WHERE ${REACHED_BUYER})::int AS delivered,
      COUNT(*) FILTER (WHERE ${CAME_BACK})::int AS "cameBack"
    FROM cod_order o
    WHERE ${sales} AND (${REACHED_BUYER} OR ${CAME_BACK}) AND ${inRangeSql(range, collectedAtSql('o'))}
  ) ended
  CROSS JOIN (
    SELECT COUNT(*) FILTER (WHERE ${CONFIRMED})::int AS confirmed, COUNT(*)::int AS placed
    FROM cod_order o
    WHERE ${sales} AND ${buyerPlacedSql('o')} AND NOT o."isSpam" AND ${inRangeSql(range, 'o."createdAt"')}
  ) placed`;
};

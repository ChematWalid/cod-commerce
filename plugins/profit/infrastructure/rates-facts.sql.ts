import { collectedAtSql, reachedBuyerSql } from '@cod/shared';
import { ofStoreSql, PARAMETERS, withinSql } from './report-parameters';

const REACHED_BUYER = reachedBuyerSql('o');
const CAME_BACK = `(NOT ${REACHED_BUYER} AND o."returnedAt" IS NOT NULL AND o."lostAt" IS NULL)`;
const CONFIRMED = `(o.status NOT IN ('Pending', 'Scheduled')
      AND (o."confirmedAt" IS NOT NULL OR o."dispatchedAt" IS NOT NULL))`;
const OWN_SALES = `o."businessId" = ${PARAMETERS.business} AND ${ofStoreSql('o')} AND o."exchangeOfOrderId" IS NULL`;

export const ORDER_COUNTS_SQL = `
  SELECT ended.delivered, ended."cameBack", placed.confirmed, placed.placed
  FROM (
    SELECT COUNT(*) FILTER (WHERE ${REACHED_BUYER})::int AS delivered,
      COUNT(*) FILTER (WHERE ${CAME_BACK})::int AS "cameBack"
    FROM cod_order o
    WHERE ${OWN_SALES} AND (${REACHED_BUYER} OR ${CAME_BACK}) AND ${withinSql(collectedAtSql('o'))}
  ) ended
  CROSS JOIN (
    SELECT COUNT(*) FILTER (WHERE ${CONFIRMED})::int AS confirmed, COUNT(*)::int AS placed
    FROM cod_order o
    WHERE ${OWN_SALES} AND NOT o."isSpam" AND ${withinSql('o."createdAt"')}
  ) placed`;

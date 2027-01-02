import type { ProfitStoreParameters } from '@cod/shared';
import { CAME_BACK, endedInSql, isSaleSql, placedInSql, REACHED_BUYER } from './counted-orders.sql';

const CONFIRMED = `(o.status NOT IN ('Pending', 'Scheduled')
      AND (o."confirmedAt" IS NOT NULL OR o."dispatchedAt" IS NOT NULL))`;

/** One row: the orders, exchanges left out, that were `delivered` or came back (`cameBack`) in a range, and those buyers `placed` in it, with how many are `confirmed` (D6424, D6442). */
export const orderCountsSql = ({ from, before, ...owner }: ProfitStoreParameters): string => `
  SELECT ended.delivered, ended."cameBack", placed.confirmed, placed.placed
  FROM (
    SELECT COUNT(*) FILTER (WHERE ${REACHED_BUYER})::int AS delivered,
      COUNT(*) FILTER (WHERE ${CAME_BACK})::int AS "cameBack"
    FROM cod_order o
    WHERE ${isSaleSql(owner)} AND ${endedInSql({ from, before })}
  ) ended
  CROSS JOIN (
    SELECT COUNT(*) FILTER (WHERE ${CONFIRMED})::int AS confirmed, COUNT(*)::int AS placed
    FROM cod_order o
    WHERE ${isSaleSql(owner)} AND ${placedInSql({ from, before })}
  ) placed`;

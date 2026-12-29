import { Allocation, type ID, type RequestContext, type TransactionalConnection } from '@vendure/core';

/** The units the `stock_movement` rows of one order line hold, for another plugin's statement. */
export const HELD_UNITS_SQL = `COALESCE(sum(CASE type WHEN 'RELEASE' THEN -quantity ELSE quantity END)
  FILTER (WHERE type IN ('ALLOCATION', 'RELEASE', 'SALE')), 0)::int`;
/** The units of one order line that left and did not come back, from the same rows. */
export const SOLD_UNITS_SQL = `COALESCE(sum(-quantity) FILTER (WHERE type IN ('SALE', 'CANCELLATION')), 0)::int`;

const OF_LINES_SQL = `
  SELECT "orderLineId"::text AS "lineId", ${HELD_UNITS_SQL} AS held
  FROM stock_movement
  WHERE "orderLineId" = ANY($1::int[]) AND type IN ('ALLOCATION', 'RELEASE', 'SALE')
  GROUP BY "orderLineId"`;

/** The units order lines hold, by line id: allocated less released less sold, so below 0 when more was sold than held. */
export type HeldUnits = ReadonlyMap<string, number>;

/** What each of the lines holds; a line that never held a unit is left out. */
export async function heldUnitsOfLines(
  connection: TransactionalConnection,
  ctx: RequestContext,
  lineIds: readonly ID[],
): Promise<HeldUnits> {
  if (lineIds.length === 0) return new Map();
  const rows = await connection
    .getRepository(ctx, Allocation)
    .query<{ lineId: string; held: number }[]>(OF_LINES_SQL, [lineIds]);
  return new Map(rows.map(({ lineId, held }) => [lineId, held]));
}

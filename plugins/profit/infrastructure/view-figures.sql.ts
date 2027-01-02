/** The SQL of what a view is grouped by: `key`, and whether a row belongs to no key at all. */
export interface ViewKey {
  readonly key: string;
  readonly isOutside: string;
}

export const amountOfSql = ({ key, isOutside }: ViewKey): string => `
    SELECT (${key})::text AS key, (${isOutside}) AS "isOutside", allotted."isGoods", allotted."isAdSpend",
      allotted.amount, allotted."isUnknown",
      NULL::boolean AS "isDelivered", NULL::boolean AS "isBack", NULL::boolean AS "isPlaced"`;

export const orderOfSql = (key: string): string => `
    SELECT (${key})::text, FALSE, FALSE, FALSE, 0, FALSE, sale."isDelivered", sale."isBack", sale."isPlaced"`;

/** One row per key of `counted`, the union of {@link amountOfSql} and {@link orderOfSql}. */
export const VIEW_FIGURES = `
  SELECT counted.key, counted."isOutside", SUM(counted.amount)::bigint AS profit,
    COALESCE(SUM(counted.amount) FILTER (WHERE counted."isGoods"), 0)::bigint AS collected,
    (-SUM(counted.amount) FILTER (WHERE counted."isAdSpend"))::bigint AS "adCost",
    bool_or(counted."isUnknown") AS "isIncomplete", COUNT(*) FILTER (WHERE counted."isDelivered")::int AS delivered,
    COUNT(*) FILTER (WHERE counted."isBack")::int AS "cameBack",
    COUNT(*) FILTER (WHERE counted."isPlaced")::int AS placed
  FROM counted
  GROUP BY 1, 2`;

import type { ProfitLineKey } from '@cod/shared';

const [GOODS, AD_SPEND] = ['goods', 'ad-spend'] as const satisfies readonly ProfitLineKey[];

/** The SQL of what a view is grouped by: `key`, and whether a row belongs to no key at all. */
export interface ViewKey {
  readonly key: string;
  readonly isOutside: string;
}

export const amountOfSql = ({ key, isOutside }: ViewKey, amount = 'allotted'): string => `
    SELECT (${key})::text AS key, (${isOutside}) AS "isOutside", ${amount}.line, ${amount}.amount, ${amount}."isUnknown",
      NULL::boolean AS "isDelivered", NULL::boolean AS "isBack", NULL::boolean AS "isPlaced"`;

export const orderOfSql = (key: string): string => `
    SELECT (${key})::text, FALSE, NULL, 0, FALSE, sale."isDelivered", sale."isBack", sale."isPlaced"`;

/** One row per key of `counted`, the union of {@link amountOfSql} and {@link orderOfSql}. */
export const VIEW_FIGURES = `
  SELECT counted.key, counted."isOutside", SUM(counted.amount)::bigint AS profit,
    COALESCE(SUM(counted.amount) FILTER (WHERE counted.line = '${GOODS}'), 0)::bigint AS collected,
    (-SUM(counted.amount) FILTER (WHERE counted.line = '${AD_SPEND}'))::bigint AS "adCost",
    bool_or(counted."isUnknown") AS "isIncomplete", COUNT(*) FILTER (WHERE counted."isDelivered")::int AS delivered,
    COUNT(*) FILTER (WHERE counted."isBack")::int AS "cameBack",
    COUNT(*) FILTER (WHERE counted."isPlaced")::int AS placed
  FROM counted
  GROUP BY 1, 2`;

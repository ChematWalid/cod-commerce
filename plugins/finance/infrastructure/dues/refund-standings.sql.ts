import type { RefundState } from '@cod/shared';

const lastAmountSql = (condition: string): string =>
  `(array_agg(entry."amount" ORDER BY entry."sequence" DESC) FILTER (WHERE ${condition}))[1]`;

const FIGURES_SQL = `SELECT entry."dueId",
    ${lastAmountSql(`entry."kind" = 'proposal'`)} AS "proposed",
    ${lastAmountSql(`entry."kind" = 'proposal' AND entry."sequence" < entry."setAt"`)} AS "seen",
    ${lastAmountSql(`entry."kind" = 'amount'`)} AS "ceiling",
    COALESCE(SUM(CASE
      WHEN entry."kind" = 'payment' THEN entry."amount"
      WHEN corrected."kind" = 'payment' THEN -entry."amount" END), 0) AS "paid"
  FROM (
    SELECT own.*, MAX(own."sequence") FILTER (WHERE own."kind" = 'amount') OVER (PARTITION BY own."dueId") AS "setAt"
    FROM "finance_due_entry" own WHERE own."businessId" = :standingBusinessId
  ) entry
  LEFT JOIN "finance_due_entry" corrected
    ON corrected."businessId" = entry."businessId" AND corrected."dueId" = entry."dueId"
    AND corrected."id" = entry."correctsId"
  GROUP BY entry."dueId"`;

/** Where each refund of `:standingBusinessId` stands: the SQL twin of `dueStateOf`. */
export const REFUND_STANDINGS_SQL = `(SELECT figures."dueId",
    LEAST(figures."proposed", figures."ceiling") - figures."paid" AS "left",
    figures."ceiling" IS NOT NULL AND figures."proposed" IS DISTINCT FROM figures."seen" AS "toReview"
  FROM (${FIGURES_SQL}) figures)`;

export const REFUND_STATE_SQL: Readonly<Record<RefundState, string>> = {
  owed: 'standing."left" > 0',
  overpaid: 'standing."left" < 0',
  settled: 'standing."left" = 0 AND NOT standing."toReview"',
  'to-review': 'standing."toReview"',
};

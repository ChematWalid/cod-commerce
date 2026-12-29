import type { RefundState } from '@cod/shared';
import { CORRECTED_ENTRY_SQL, heldSql, lastAmountSql } from './entry-figures.sql';

const FIGURES_SQL = `SELECT entry."dueId",
    ${lastAmountSql(`entry."kind" = 'proposal'`)} AS "proposed",
    ${lastAmountSql(`entry."kind" = 'proposal' AND entry."sequence" < entry."setAt"`)} AS "seen",
    ${lastAmountSql(`entry."kind" = 'amount'`)} AS "ceiling",
    ${heldSql('payment')} AS "paid"
  FROM (
    SELECT own.*, MAX(own."sequence") FILTER (WHERE own."kind" = 'amount') OVER (PARTITION BY own."dueId") AS "setAt"
    FROM "finance_due_entry" own WHERE own."businessId" = :standingBusinessId
  ) entry
  ${CORRECTED_ENTRY_SQL}
  GROUP BY entry."dueId"`;

/** Where each refund of `:standingBusinessId` stands: the SQL twin of `dueStateOf`. */
export const REFUND_STANDINGS_SQL = `(SELECT figures."dueId",
    LEAST(figures."proposed", figures."ceiling") - figures."paid" AS "left",
    FALSE AS "isAhead",
    figures."ceiling" IS NOT NULL AND figures."proposed" IS DISTINCT FROM figures."seen" AS "toReview"
  FROM (${FIGURES_SQL}) figures)`;

export const REFUND_STATE_SQL: Readonly<Record<RefundState, string>> = {
  owed: 'standing."left" > 0',
  overpaid: 'standing."left" < 0',
  settled: 'standing."left" = 0 AND NOT standing."toReview"',
  'to-review': 'standing."toReview"',
};

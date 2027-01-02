import type { CompensationState } from '@cod/shared';
import { CORRECTED_ENTRY_SQL, heldSql, lastAmountSql } from './entry-figures.sql';

const FIGURES_SQL = `SELECT lost."id" AS "dueId",
    COALESCE(BOOL_OR(entry."kind" = 'reversed'), FALSE) AS "isReversed",
    ${lastAmountSql(`entry."kind" = 'amount'`)} AS "amount",
    ${heldSql('payment')} AS "received",
    ${heldSql('given-back')} + ${heldSql('kept')} AS "answered"
  FROM "finance_due" lost
  LEFT JOIN "finance_due_entry" entry ON entry."businessId" = lost."businessId" AND entry."dueId" = lost."id"
  ${CORRECTED_ENTRY_SQL}
  WHERE lost."businessId" = :standingBusinessId AND lost."kind" = 'carrier-compensation'
  GROUP BY lost."id"`;

/** Where each compensation of `:standingBusinessId` stands: the SQL twin of `compensationStandingOf`. */
export const COMPENSATION_STANDINGS_SQL = `(SELECT figures."dueId", figures."isReversed",
    NOT figures."isReversed" AND figures."amount" IS NULL AS "isAhead",
    CASE WHEN figures."isReversed" THEN figures."received" - figures."answered"
      ELSE figures."amount" - LEAST(figures."amount", figures."received") END AS "left"
  FROM (${FIGURES_SQL}) figures)`;

export const COMPENSATION_STATE_SQL: Readonly<Record<CompensationState, string>> = {
  owed: 'NOT standing."isReversed" AND standing."left" IS DISTINCT FROM 0',
  'to-answer': 'standing."isReversed" AND standing."left" <> 0',
  settled: 'standing."left" = 0',
};

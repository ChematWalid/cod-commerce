import { firstOrdersSql } from '@cod/plugin-order-intake';
import type { RefundState } from '@cod/shared';
import type { AddedUpState } from '../../domain/ports/dues.port';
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

const OWN_SQL = `SELECT refund."id" AS "dueId",
    COALESCE(exchange."firstId", refund."codOrderId") AS "familyId",
    LEAST(figures."proposed", figures."ceiling") - figures."paid" AS "left",
    figures."ceiling" IS NOT NULL AND figures."proposed" IS DISTINCT FROM figures."seen" AS "toReview"
  FROM "finance_due" refund
  JOIN (${FIGURES_SQL}) figures ON figures."dueId" = refund."id"
  LEFT JOIN (${firstOrdersSql(':standingBusinessId')}) exchange ON exchange."orderId" = refund."codOrderId"
  WHERE refund."businessId" = :standingBusinessId AND refund."kind" = 'buyer-refund'`;

const AMONG_FAMILY_SQL = `SELECT own.*,
    SUM(own."left") OVER (PARTITION BY own."familyId") AS "leftInAll",
    own."dueId" = MIN(own."dueId") OVER (PARTITION BY own."familyId") AS "isFirstOfFamily"
  FROM (${OWN_SQL}) own`;

/** Where each refund of `:standingBusinessId` stands: the SQL twin of `refundStandingAmong`. */
export const REFUND_STANDINGS_SQL = `(SELECT among."dueId", among."toReview", among."leftInAll", among."isFirstOfFamily",
    FALSE AS "isAhead",
    CASE WHEN among."left" > 0 THEN LEAST(among."left", GREATEST(among."leftInAll", 0)) ELSE among."left" END AS "left"
  FROM (${AMONG_FAMILY_SQL}) among)`;

export const REFUND_STATE_SQL: Readonly<Record<RefundState, string>> = {
  owed: 'standing."left" > 0',
  overpaid: 'standing."left" < 0',
  settled: 'standing."left" = 0 AND NOT standing."toReview"',
  'to-review': 'standing."toReview"',
};

export const ADDED_UP_ONCE_SQL: Readonly<Record<AddedUpState, string>> = {
  owed: 'standing."isFirstOfFamily" AND standing."leftInAll" > 0',
  overpaid: 'standing."isFirstOfFamily" AND standing."leftInAll" < 0',
  settled: 'standing."isFirstOfFamily" AND standing."leftInAll" = 0',
};

import type { RefundState } from '@cod/shared';

const entriesSql = (selected: string, condition: string, rest = ''): string =>
  `(SELECT ${selected} FROM "finance_due_entry" own
     WHERE own."businessId" = due."businessId" AND own."dueId" = due."id" AND ${condition}${rest})`;

const lastSql = (kind: 'proposal' | 'amount'): string =>
  entriesSql('own."amount"', `own."kind" = '${kind}'`, ' ORDER BY own."id" DESC LIMIT 1');

const PAID_SQL = entriesSql(
  `COALESCE(SUM(CASE WHEN own."kind" = 'payment' THEN own."amount" ELSE -own."amount" END), 0)`,
  `own."kind" IN ('payment', 'correction')`,
);

export const REFUND_LEFT_SQL = `(LEAST(${lastSql('proposal')}, ${lastSql('amount')}) - ${PAID_SQL})`;

export const REFUND_STATE_SQL: Readonly<Record<RefundState, string>> = {
  owed: `${REFUND_LEFT_SQL} > 0`,
  overpaid: `${REFUND_LEFT_SQL} < 0`,
  settled: `${REFUND_LEFT_SQL} = 0`,
};

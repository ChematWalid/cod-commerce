import type { DueEntryKind } from '@cod/shared';

export const lastAmountSql = (condition: string): string =>
  `(array_agg(entry."amount" ORDER BY entry."sequence" DESC) FILTER (WHERE ${condition}))[1]`;

export const heldSql = (kind: DueEntryKind): string =>
  `COALESCE(SUM(CASE
      WHEN entry."kind" = '${kind}' THEN entry."amount"
      WHEN corrected."kind" = '${kind}' THEN -entry."amount" END), 0)`;

export const CORRECTED_ENTRY_SQL = `LEFT JOIN "finance_due_entry" corrected
    ON corrected."businessId" = entry."businessId" AND corrected."dueId" = entry."dueId"
    AND corrected."id" = entry."correctsId"`;

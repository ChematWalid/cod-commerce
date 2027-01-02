import { appendOnlySql } from '../append-only';

const APPEND_ONLY_TABLES = ['expense_amount', 'expense_change', 'expense_entry', 'ad_spend', 'exchange_rate'] as const;

/** What `synchronize` cannot make for costs, ad spend and exchange rates: their records are append-only. */
export const COST_GUARDS_SQL: readonly string[] = APPEND_ONLY_TABLES.flatMap(appendOnlySql);

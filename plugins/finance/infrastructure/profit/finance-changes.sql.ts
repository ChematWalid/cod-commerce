import type { ProfitParameters } from '@cod/shared';
import { costChangesSql } from './cost-changes.sql';
import { moneyChangesSql } from './money-changes.sql';

/** What changed the money between two instants after that range ended: fees, payouts, refunds, compensations, costs, ad spend and rates told late, corrected or undone (D6438). */
export const financeChangesSql = (parameters: ProfitParameters): string =>
  [moneyChangesSql(parameters), costChangesSql(parameters)].join('\n  UNION ALL');

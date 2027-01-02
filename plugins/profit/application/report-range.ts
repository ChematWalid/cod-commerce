import {
  BUSINESS_TIME_ZONE,
  dayStartIn,
  daysAfter,
  type ProfitRangeQuery,
  StoreNotFoundError,
  type TenantScope,
} from '@cod/shared';
import type { ReportRange, Stores } from './report-ports';

export const isOver = ({ before }: ReportRange): boolean => before.getTime() <= Date.now();

export async function ownRangeOf(
  stores: Stores,
  scope: TenantScope,
  { from, to, storeId }: ProfitRangeQuery,
): Promise<ReportRange> {
  if (storeId !== undefined && !(await stores.has(scope, storeId))) throw new StoreNotFoundError();
  return {
    from: dayStartIn(from, BUSINESS_TIME_ZONE),
    before: dayStartIn(daysAfter(to, 1), BUSINESS_TIME_ZONE),
    storeId,
  };
}

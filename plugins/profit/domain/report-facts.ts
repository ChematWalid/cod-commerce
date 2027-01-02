import type { ProfitLineKey } from '@cod/shared';

/** The amounts of one line on one day, of one kind, added up; `isShared` when they belong to no store while one was asked for. */
export interface ReportRow {
  readonly line: ProfitLineKey;
  readonly day: string;
  readonly category: string | null;
  readonly isShared: boolean;
  readonly amount: number;
  readonly isUnknown: boolean;
  readonly unpricedProductIds: readonly string[];
}

/** The orders, exchanges left out, that ended in the range, and those placed in it. */
export interface OrderCounts {
  readonly delivered: number;
  readonly cameBack: number;
  readonly confirmed: number;
  readonly placed: number;
}

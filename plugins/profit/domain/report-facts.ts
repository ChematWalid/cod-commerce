import type { ProfitLineKey } from '@cod/shared';

export interface ReportRow {
  readonly line: ProfitLineKey;
  readonly day: string;
  readonly category: string | null;
  readonly isShared: boolean;
  readonly amount: number;
  readonly unpricedProductIds: readonly (string | null)[];
  readonly unpricedPackagingIds: readonly string[];
}

export interface OrderCounts {
  readonly delivered: number;
  readonly cameBack: number;
  readonly confirmed: number;
  readonly placed: number;
}

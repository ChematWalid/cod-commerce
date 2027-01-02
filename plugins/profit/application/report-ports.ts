import type { TenantScope } from '@cod/shared';
import type { OrderCounts, ReportRow } from '../domain/report-facts';

export interface ReportRange {
  readonly from: Date;
  readonly before: Date;
  readonly storeId?: string;
}

export interface ProfitReads {
  rows(scope: TenantScope, range: ReportRange): Promise<readonly ReportRow[]>;
  orders(scope: TenantScope, range: ReportRange): Promise<OrderCounts>;
  missingUnits(scope: TenantScope, range: ReportRange): Promise<number>;
}

export interface RefundsOwed {
  owedCount(scope: TenantScope, range: ReportRange): Promise<number>;
}

export interface FixedCosts {
  areUntold(scope: TenantScope): Promise<boolean>;
}

export interface Stores {
  has(scope: TenantScope, storeId: string): Promise<boolean>;
}

export const PROFIT_VIEWS = ['report', 'health'] as const;
export type ProfitView = (typeof PROFIT_VIEWS)[number];

export interface ReportSignals {
  measured<T>(view: ProfitView, scope: TenantScope, work: () => Promise<T>): Promise<T>;
}

export interface ReportPorts {
  readonly reads: ProfitReads;
  readonly refunds: RefundsOwed;
  readonly fixedCosts: FixedCosts;
  readonly stores: Stores;
  readonly signals: ReportSignals;
}

export interface ReportSight {
  readonly seesCategories: boolean;
  readonly seesRefunds: boolean;
}

import type { TenantScope } from '@cod/shared';
import type { OrderCounts, ReportRow } from '../domain/report-facts';
import type { ToldChange } from '../domain/told-change';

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

export interface ChangePosition {
  readonly occurredAt: Date;
  readonly id: string;
}

export interface ChangeWindow {
  readonly after?: ChangePosition;
  readonly limit: number;
}

export interface ToldChanges {
  readonly rows: readonly ToldChange[];
  readonly next: ChangePosition | null;
}

export interface ReportSight {
  readonly seesExpenses: boolean;
  readonly seesRefunds: boolean;
}

export type ChangeSight = Pick<ReportSight, 'seesExpenses'>;

export interface ChangeReads {
  count(scope: TenantScope, range: ReportRange, sight: ChangeSight): Promise<number>;
  newestFirst(scope: TenantScope, range: ReportRange, window: ChangeWindow, sight: ChangeSight): Promise<ToldChanges>;
}

export type NamesById = ReadonlyMap<string, string | null>;

export interface OrderNumbers {
  numbersOf(scope: TenantScope, codOrderIds: readonly string[]): Promise<NamesById>;
}

export interface ExpenseNames {
  namesOf(scope: TenantScope, ids: readonly string[]): Promise<NamesById>;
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

export const PROFIT_VIEWS = ['report', 'health', 'changes', 'products', 'wilayas', 'ads'] as const;
export type ProfitView = (typeof PROFIT_VIEWS)[number];

export interface ReportSignals {
  measured<T>(view: ProfitView, scope: TenantScope, work: () => Promise<T>): Promise<T>;
}

export interface ReportPorts {
  readonly reads: ProfitReads;
  readonly changes: ChangeReads;
  readonly refunds: RefundsOwed;
  readonly fixedCosts: FixedCosts;
  readonly stores: Stores;
  readonly signals: ReportSignals;
}

export interface ChangePorts {
  readonly changes: ChangeReads;
  readonly orders: OrderNumbers;
  readonly expenses: ExpenseNames;
  readonly stores: Stores;
  readonly signals: ReportSignals;
}

import type { TenantScope } from '@cod/shared';
import type { Correction } from '../costs/correction';
import type { PagePosition, PageWindow } from '../page';
import type { BookedDays } from './expenses.port';

export interface PaidSalary {
  readonly paymentId: string;
  readonly memberId: string;
  readonly administratorId: number;
  readonly amount: number;
  readonly paidAt: Date;
}

export interface SalaryCharge extends Omit<PaidSalary, 'paidAt'> {
  readonly paidOn: string;
  readonly walletId: string;
}

export interface ListedSalary extends PagePosition, Pick<SalaryCharge, 'memberId' | 'paidOn' | 'amount'> {
  readonly corrections: readonly Correction[];
}

export interface SalariesOfMonth extends PagePosition {
  readonly month: string;
  readonly amount: number;
}

export interface Salaries {
  book(tx: TenantScope, charge: SalaryCharge): Promise<string>;
  latestFirst(scope: TenantScope, days: BookedDays, window: PageWindow): Promise<readonly ListedSalary[]>;
  byMonth(scope: TenantScope, days: BookedDays): Promise<readonly SalariesOfMonth[]>;
}

export interface MemberNames {
  of(scope: TenantScope, memberIds: readonly string[]): Promise<ReadonlyMap<string, string>>;
}

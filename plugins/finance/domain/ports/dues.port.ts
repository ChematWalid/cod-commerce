import type { CompensationState, RefundState, TenantScope } from '@cod/shared';
import type { Compensation, LostParcel } from '../dues/compensation';
import type { Due, DueEntry, NewDue, NewDueEntry } from '../dues/due';
import type { PageWindow } from '../page';

export interface RefundsFound {
  readonly refunds: readonly Due[];
  readonly entries: readonly DueEntry[];
}

export type AddedUpState = Exclude<RefundState, 'settled' | 'to-review'>;

export interface CompensationsFound {
  readonly compensations: readonly Compensation[];
  readonly entries: readonly DueEntry[];
}

export type CompensationsAsked = { readonly parcelId: string } | { readonly state: CompensationState };

export interface OpenedCompensation {
  readonly compensation: Compensation;
  readonly isNew: boolean;
}

export interface Dues {
  findRefund(scope: TenantScope, id: string): Promise<Due | null>;
  lockRefund(tx: TenantScope, id: string): Promise<Due | null>;
  lockRefundOf(tx: TenantScope, refund: Pick<Due, 'codOrderId' | 'returnId'>): Promise<Due | null>;
  openRefund(tx: TenantScope, due: Omit<NewDue, 'kind'>): Promise<Due>;
  entriesOf(scope: TenantScope, dueId: string): Promise<readonly DueEntry[]>;
  append(tx: TenantScope, due: Due, entry: NewDueEntry): Promise<string>;
  oldestFirst(scope: TenantScope, state: RefundState, window: PageWindow): Promise<RefundsFound>;
  refundsOfOrders(scope: TenantScope, codOrderIds: readonly string[]): Promise<RefundsFound>;
  leftIn(scope: TenantScope, state: AddedUpState): Promise<bigint>;
  openCompensation(tx: TenantScope, lost: LostParcel): Promise<OpenedCompensation>;
  findCompensation(scope: TenantScope, id: string): Promise<Compensation | null>;
  lockCompensation(tx: TenantScope, id: string): Promise<Compensation | null>;
  compensationsOldestFirst(
    scope: TenantScope,
    asked: CompensationsAsked,
    window: PageWindow,
  ): Promise<CompensationsFound>;
  leftInCompensations(scope: TenantScope, asked: CompensationsAsked): Promise<bigint>;
}

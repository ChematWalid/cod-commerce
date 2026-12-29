import type { RefundState, TenantScope } from '@cod/shared';
import type { Due, DueEntry, NewDue, NewDueEntry } from '../dues/due';
import type { PageWindow } from '../page';

export interface RefundsFound {
  readonly refunds: readonly Due[];
  readonly entries: readonly DueEntry[];
}

export interface Dues {
  lockRefund(tx: TenantScope, id: string): Promise<Due | null>;
  lockRefundOf(tx: TenantScope, refund: Pick<Due, 'codOrderId' | 'returnId'>): Promise<Due | null>;
  openRefund(tx: TenantScope, due: Omit<NewDue, 'kind'>): Promise<Due>;
  entriesOf(scope: TenantScope, dueId: string): Promise<readonly DueEntry[]>;
  append(tx: TenantScope, due: Due, entry: NewDueEntry): Promise<string>;
  oldestFirst(scope: TenantScope, state: RefundState, window: PageWindow): Promise<RefundsFound>;
  leftIn(scope: TenantScope, state: RefundState): Promise<bigint>;
}

import type { RefundState, TenantScope } from '@cod/shared';
import { type Due, type DueEntry, type DueStanding, ceilingIn, dueStateOf, proposedIn } from '../../domain/dues/due';
import { type RefundStanding, refundStandingAmong } from '../../domain/dues/refund-standing';
import { type Page, pageOf, type PageWindow } from '../../domain/page';
import type { DuePorts } from './due-ports';
import { otherRefundsOf } from './refund-family';

export interface ListedRefund extends Due, Omit<RefundStanding, 'amount'> {
  readonly occurredAt: Date;
  readonly orderNumber: string | null;
  readonly proposed: number;
  readonly amount: number;
  readonly ceiling: { readonly amount: number; readonly actorId: string | null; readonly occurredAt: Date } | null;
  readonly entries: readonly DueEntry[];
}

export interface RefundsPage extends Page<ListedRefund> {
  readonly total: string | null;
}

interface RefundContext {
  readonly orderNumbers: ReadonlyMap<string, string | null>;
  readonly others: readonly DueStanding[];
}

export function listedRefundOf(
  due: Due,
  entries: readonly DueEntry[],
  { orderNumbers, others }: RefundContext,
): ListedRefund {
  const standing = refundStandingAmong(dueStateOf(entries), others);
  return {
    ...{ ...due, ...standing, entries, occurredAt: due.dueAt, amount: standing.amount ?? 0 },
    orderNumber: orderNumbers.get(due.codOrderId) ?? null,
    proposed: proposedIn(entries) ?? 0,
    ceiling: ceilingIn(entries),
  };
}

export class DueListService {
  constructor(private readonly ports: Pick<DuePorts, 'dues' | 'sources'>) {}

  async refunds(scope: TenantScope, state: RefundState, { after, limit }: PageWindow): Promise<RefundsPage> {
    const { dues, sources } = this.ports;
    const found = await dues.oldestFirst(scope, state, { after, limit: limit + 1 });
    const orderIds = found.refunds.map(({ codOrderId }) => codOrderId);
    const orderNumbers = await sources.orderNumbersOf(scope, orderIds);
    const othersOf = await otherRefundsOf(this.ports, scope, orderIds);
    const listed = found.refunds.map((due) =>
      listedRefundOf(
        due,
        found.entries.filter(({ dueId }) => dueId === due.id),
        { orderNumbers, others: othersOf(due) },
      ),
    );
    return { ...pageOf(listed, limit), total: await this.totalOf(scope, state) };
  }

  private async totalOf(scope: TenantScope, state: RefundState): Promise<string | null> {
    if (state === 'to-review') return null;
    return state === 'settled' ? '0' : String(await this.ports.dues.leftIn(scope, state));
  }
}

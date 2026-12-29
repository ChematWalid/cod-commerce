import type { RefundState, TenantScope } from '@cod/shared';
import { type Due, type DueEntry, type DueStanding, ceilingIn, dueStateOf, proposedIn } from '../../domain/dues/due';
import { type Page, pageOf, type PageWindow } from '../../domain/page';
import type { DuePorts } from './due-ports';

export interface ListedRefund extends Due, Omit<DueStanding, 'amount'> {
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

export function listedRefundOf(
  due: Due,
  entries: readonly DueEntry[],
  orderNumbers: ReadonlyMap<string, string | null>,
): ListedRefund {
  const standing = dueStateOf(entries);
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
    const numbers = await sources.orderNumbersOf(
      scope,
      found.refunds.map(({ codOrderId }) => codOrderId),
    );
    const listed = found.refunds.map((due) =>
      listedRefundOf(
        due,
        found.entries.filter(({ dueId }) => dueId === due.id),
        numbers,
      ),
    );
    return { ...pageOf(listed, limit), total: await this.totalOf(scope, state) };
  }

  private async totalOf(scope: TenantScope, state: RefundState): Promise<string | null> {
    if (state === 'to-review') return null;
    return state === 'settled' ? '0' : String(await this.ports.dues.leftIn(scope, state));
  }
}

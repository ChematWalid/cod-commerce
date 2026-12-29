import type { DueEntryKind, DueKind, DueMethod, DueState } from '@cod/shared';

export interface Due {
  readonly id: string;
  readonly kind: DueKind;
  readonly storeId: string;
  readonly codOrderId: string;
  readonly returnId: string | null;
  readonly dueAt: Date;
}

export type NewDue = Omit<Due, 'id'>;

export interface DueEntry {
  readonly id: string;
  readonly dueId: string;
  readonly kind: DueEntryKind;
  readonly amount: number | null;
  readonly walletId: string | null;
  readonly method: DueMethod | null;
  readonly occurredAt: Date;
  readonly correctsId: string | null;
  readonly actorId: string | null;
  readonly note: string | null;
}

export interface NewDueEntry {
  readonly kind: DueEntryKind;
  readonly amount: number;
  readonly occurredAt: Date;
  readonly walletId?: string;
  readonly method?: DueMethod;
  readonly correctsId?: string;
  readonly actorId?: number;
  readonly note?: string;
}

export interface DueStanding {
  readonly state: DueState;
  readonly amount: number | null;
  readonly paid: number;
  readonly left: number;
}

type Counted = Pick<DueEntry, 'id' | 'kind' | 'amount' | 'correctsId'>;

const sumOf = (entries: readonly Counted[]): number => entries.reduce((sum, { amount }) => sum + (amount ?? 0), 0);

export const lastAmountOf = (kind: 'proposal' | 'amount', entries: readonly Counted[]): number | null =>
  entries.findLast((entry) => entry.kind === kind)?.amount ?? null;

export const heldBy = ({ id, amount }: Counted, entries: readonly Counted[]): number =>
  (amount ?? 0) - sumOf(entries.filter(({ correctsId }) => correctsId === id));

function stateOf(amount: number | null, left: number): DueState {
  if (amount === null || left > 0) return 'owed';
  return left < 0 ? 'overpaid' : 'settled';
}

export function dueStateOf(entries: readonly Counted[]): DueStanding {
  const amounts = [lastAmountOf('proposal', entries), lastAmountOf('amount', entries)].filter((one) => one !== null);
  const amount = amounts.length === 0 ? null : Math.min(...amounts);
  const payments = entries.filter(({ kind }) => kind === 'payment');
  const paid = payments.reduce((sum, payment) => sum + heldBy(payment, entries), 0);
  const left = (amount ?? 0) - paid;
  return { state: stateOf(amount, left), amount, paid, left };
}

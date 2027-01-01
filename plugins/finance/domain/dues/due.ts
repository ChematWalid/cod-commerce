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
  readonly amount: number | null;
  readonly occurredAt: Date;
  readonly walletId?: string | null;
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
  readonly toReview: boolean;
}

export type Counted = Pick<DueEntry, 'id' | 'kind' | 'amount' | 'correctsId'>;

const sumOf = (entries: readonly Counted[]): number => entries.reduce((sum, { amount }) => sum + (amount ?? 0), 0);

export const proposedIn = (entries: readonly Counted[]): number | null =>
  entries.findLast(({ kind }) => kind === 'proposal')?.amount ?? null;

const isAmount = ({ kind }: Counted): boolean => kind === 'amount';

export const amountIn = (entries: readonly Counted[]): number | null => entries.findLast(isAmount)?.amount ?? null;

export function ceilingIn<T extends Counted>(entries: readonly T[]): (T & { readonly amount: number }) | null {
  const set = entries.findLast(isAmount);
  return set === undefined || set.amount === null ? null : { ...set, amount: set.amount };
}

const seenWithCeiling = (entries: readonly Counted[]): number | null =>
  proposedIn(entries.slice(0, entries.findLastIndex(isAmount)));

export const heldBy = ({ id, amount }: Counted, entries: readonly Counted[]): number =>
  (amount ?? 0) - sumOf(entries.filter(({ correctsId }) => correctsId === id));

export const heldIn = (entries: readonly Counted[], kind: DueEntryKind): number =>
  entries.filter((entry) => entry.kind === kind).reduce((sum, entry) => sum + heldBy(entry, entries), 0);

function stateOf(amount: number | null, left: number): DueState {
  if (amount === null || left > 0) return 'owed';
  return left < 0 ? 'overpaid' : 'settled';
}

export function dueStateOf(entries: readonly Counted[]): DueStanding {
  const [proposed, ceiling] = [proposedIn(entries), ceilingIn(entries)];
  const amount = proposed === null || ceiling === null ? proposed : Math.min(proposed, ceiling.amount);
  const paid = heldIn(entries, 'payment');
  const left = (amount ?? 0) - paid;
  const toReview = ceiling !== null && proposed !== seenWithCeiling(entries);
  return { state: stateOf(amount, left), amount, paid, left, toReview };
}

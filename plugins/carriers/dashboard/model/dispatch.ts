import type { DispatchBatchResult, DispatchFailure, DispatchReason, ParcelState } from '@cod/shared';

const POLL_MS = 1000;

/** One POST of the dialog: its orders, what it refused at once, the batch's latest poll, or why it was not sent. */
export interface SentBatch {
  readonly ids: readonly string[];
  readonly refused: readonly DispatchFailure[];
  readonly result: DispatchBatchResult | undefined;
  readonly errorId: string | null;
}

/** Where one order of the dialog stands. */
export type DispatchOutcome =
  | { readonly kind: 'pending' | 'dispatched' }
  | { readonly kind: 'refused'; readonly reason: DispatchReason }
  | { readonly kind: 'unsent'; readonly errorId: string };

/** One request per agent: the orders of `ids`, in order, by the agent `choices` gives each. */
export function groupByAgent(ids: readonly string[], choices: Readonly<Record<string, string>>) {
  const groups = new Map<string, string[]>();
  for (const id of ids) {
    const agentId = choices[id] ?? '';
    groups.set(agentId, [...(groups.get(agentId) ?? []), id]);
  }
  return [...groups].map(([agentId, grouped]) => ({ agentId, ids: grouped }));
}

/** A batch is polled every second until nothing is pending; a failed poll waits for the member's retry. */
export const pollIntervalOf = (result: DispatchBatchResult | undefined, failed: boolean): number | false =>
  failed || result?.pending.length === 0 ? false : POLL_MS;

function outcomeOf(id: string, { refused, result, errorId }: SentBatch): DispatchOutcome {
  if (errorId !== null) return { kind: 'unsent', errorId };
  if (result?.dispatchedOrders.some((done) => done === id)) return { kind: 'dispatched' };
  // The poll leaves out what the member cannot reach, so what the POST refused still counts.
  const failure = [...(result?.failureReasons ?? []), ...refused].find(({ codOrderId }) => codOrderId === id);
  return failure === undefined ? { kind: 'pending' } : { kind: 'refused', reason: failure.reason };
}

/** Every order sent, by what the latest request that holds it says. */
export function outcomesOf(batches: readonly SentBatch[]): ReadonlyMap<string, DispatchOutcome> {
  return new Map(batches.flatMap((batch) => batch.ids.map((id) => [id, outcomeOf(id, batch)] as const)));
}

/** The orders the carrier may already have: only these are ever sent with `retryUnanswered`. */
export const unansweredIdsOf = (outcomes: ReadonlyMap<string, DispatchOutcome>): readonly string[] =>
  [...outcomes].flatMap(([id, outcome]) =>
    outcome.kind === 'refused' && outcome.reason === 'carrierNoAnswer' ? [id] : [],
  );

/** A cancelled order whose parcel the carrier already took: only the carrier can send it back. */
export const needsRecall = (cancelled: boolean, parcel: { readonly state: ParcelState } | null): boolean =>
  cancelled && parcel?.state === 'dispatched';

/** The counts over every request together. */
export function summaryOf(outcomes: ReadonlyMap<string, DispatchOutcome>) {
  const count = (kind: DispatchOutcome['kind']) => [...outcomes.values()].filter((o) => o.kind === kind).length;
  return { dispatched: count('dispatched'), total: outcomes.size, pending: count('pending') };
}

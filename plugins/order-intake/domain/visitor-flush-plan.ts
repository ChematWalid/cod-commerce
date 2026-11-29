import {
  type BufferedVisit,
  compareKeys,
  isWithinVisitorRetention,
  type VisitorHit,
  type VisitorSessionUpdate,
  visitorSessionsOf,
} from './visitor';

/** A buffered visit that can still be written. */
export interface WritableVisit {
  readonly streamId: string;
  readonly hit: VisitorHit;
}

/** What one flush run writes, and what it deletes unwritten. */
export interface VisitorFlushPlan {
  /** The events to insert, in stream id order (one lock order for overlapping runs, D3482). */
  readonly events: readonly WritableVisit[];
  /** One session update per business, store and device of the whole run (#355), in key order. */
  readonly sessions: readonly VisitorSessionUpdate[];
  /** Entries deleted unwritten: unreadable, a beacon, or past the retention. */
  readonly unwritable: number;
  /** Page views deleted unwritten because their store had used its budget for the run (#355). */
  readonly overBudget: number;
}

/** Only page views are written (D3482): a beacon an earlier build left in the stream is deleted unwritten. */
const isWritable = (entry: BufferedVisit, now: Date): entry is WritableVisit =>
  entry.hit?.kind === 'track' && isWithinVisitorRetention(entry.hit, now);

/**
 * The rows one flush run writes from `entries` (oldest first): readable page views within the retention, at most
 * `storeBudget` per store (the oldest kept, so a flood cannot crowd out what came before it), and the sessions of the
 * kept ones merged over the whole run, so a device seen in several batches is upserted once.
 */
export function visitorFlushPlanOf(
  entries: readonly BufferedVisit[],
  now: Date,
  storeBudget: number,
): VisitorFlushPlan {
  const used = new Map<string, number>();
  const kept: WritableVisit[] = [];
  let unwritable = 0;
  let overBudget = 0;
  for (const entry of entries) {
    if (!isWritable(entry, now)) {
      unwritable += 1;
      continue;
    }
    const count = used.get(entry.hit.storeId) ?? 0;
    if (count >= storeBudget) {
      overBudget += 1;
      continue;
    }
    used.set(entry.hit.storeId, count + 1);
    kept.push(entry);
  }
  return {
    events: [...kept].sort((left, right) => compareKeys(left.streamId, right.streamId)),
    sessions: visitorSessionsOf(kept.map((visit) => visit.hit)),
    unwritable,
    overBudget,
  };
}

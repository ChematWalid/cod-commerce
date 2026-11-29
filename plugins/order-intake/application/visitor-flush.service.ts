import type { OperationContext } from '../domain/ports/operation-context.port';
import type { VisitorDrainPort, VisitorRowWriterPort } from '../domain/ports/visitor.port';
import {
  type BufferedVisit,
  compareKeys,
  isWithinVisitorRetention,
  type VisitorHit,
  visitorSessionsOf,
} from '../domain/visitor';
import { VISITOR_FLUSH_BATCH, VISITOR_FLUSH_MAX_BATCHES } from '../domain/visitor-constants';

/** What the flush drains and writes through. */
export interface VisitorFlushPorts {
  readonly drain: VisitorDrainPort;
  readonly rows: VisitorRowWriterPort;
}

/** What one run did: rows offered to `visitor_event`, and entries dropped unwritten (unreadable or past retention). */
export interface VisitorFlushReport {
  readonly written: number;
  readonly dropped: number;
  [count: string]: number;
}

/** A buffered visit that can still be written. */
interface WritableVisit {
  readonly streamId: string;
  readonly hit: VisitorHit;
}

/**
 * The flush of the page-view stream into `visitor_event` and `visitor_session` (D3417, D3482): read the oldest
 * entries, write their rows in key order (so overlapping runs lock rows in one order), then delete them. At least
 * once: a crash between the write and the delete re-reads the entries, and both
 * writes are idempotent (an event is keyed by its stream entry id, a session upsert only widens its first and last
 * seen), so running it twice keeps the same rows.
 */
export class VisitorFlushService {
  constructor(private readonly ports: VisitorFlushPorts) {}

  /** Drains up to `VISITOR_FLUSH_MAX_BATCHES` batches; safe to run late and twice. */
  async flush(ctx: OperationContext, now: Date): Promise<VisitorFlushReport> {
    let written = 0;
    let dropped = 0;
    for (let batch = 0; batch < VISITOR_FLUSH_MAX_BATCHES; batch += 1) {
      const entries = await this.ports.drain.oldest(VISITOR_FLUSH_BATCH);
      const writable = entries.filter((entry): entry is WritableVisit => isWritable(entry, now));
      await this.write(ctx, writable);
      await this.ports.drain.remove(entries.map((entry) => entry.streamId));
      written += writable.length;
      dropped += entries.length - writable.length;
      if (entries.length < VISITOR_FLUSH_BATCH) break;
    }
    return { written, dropped };
  }

  private async write(ctx: OperationContext, visits: readonly WritableVisit[]): Promise<void> {
    if (visits.length === 0) return;
    const ordered = [...visits].sort((left, right) => compareKeys(left.streamId, right.streamId));
    await this.ports.rows.insertEvents(ctx, ordered);
    await this.ports.rows.upsertSessions(ctx, visitorSessionsOf(visits.map((visit) => visit.hit)));
  }
}

/** Only page views are written (D3482): a beacon an earlier build left in the stream is deleted unwritten. */
const isWritable = (entry: BufferedVisit, now: Date): boolean =>
  entry.hit?.kind === 'track' && isWithinVisitorRetention(entry.hit, now);

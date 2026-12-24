import type { IntakeFlowMeter } from '../domain/ports/intake-flow-meter.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { VisitorDrainPort, VisitorDropMeter, VisitorRowWriterPort } from '../domain/ports/visitor.port';
import type { BufferedVisit } from '../domain/visitor';
import {
  VISITOR_FLUSH_BATCH,
  VISITOR_FLUSH_MAX_BATCHES,
  VISITOR_FLUSH_STORE_EVENT_BUDGET,
} from '../domain/visitor-constants';
import { visitorFlushPlanOf } from '../domain/visitor-flush-plan';

/** What the flush drains, writes and counts through. */
export interface VisitorFlushPorts {
  readonly drain: VisitorDrainPort;
  readonly rows: VisitorRowWriterPort;
  readonly drops: VisitorDropMeter;
  readonly flow: Pick<IntakeFlowMeter, 'visitorsFlushed'>;
}

/**
 * What one run did: rows offered to `visitor_event`, entries dropped unwritten (unreadable or past retention), and page
 * views dropped because their store had used its budget for the run.
 */
export interface VisitorFlushReport {
  readonly written: number;
  readonly dropped: number;
  readonly overBudget: number;
  [count: string]: number;
}

/** `items` in slices of at most `size`. */
function chunksOf<T>(items: readonly T[], size: number): T[][] {
  const chunks: T[][] = [];
  for (let start = 0; start < items.length; start += size) chunks.push(items.slice(start, start + size));
  return chunks;
}

/**
 * The flush of the page-view stream into `visitor_event` and `visitor_session` (D3417, D3482, #355): read up to
 * `VISITOR_FLUSH_MAX_BATCHES` batches of the oldest entries, keep at most `VISITOR_FLUSH_STORE_EVENT_BUDGET` page views
 * per store, upsert one session per device for the whole run, then insert the events in key order and delete each
 * slice once written. At least once: every write is idempotent (an event is keyed by its stream entry id, a session
 * upsert only widens its first and last seen), and the sessions go first, so a crash at any point leaves the entries
 * whose rows are not all written in the stream for the next run.
 */
export class VisitorFlushService {
  constructor(private readonly ports: VisitorFlushPorts) {}

  /** Drains up to `VISITOR_FLUSH_MAX_BATCHES` batches; safe to run late and twice. */
  async flush(ctx: OperationContext, now: Date): Promise<VisitorFlushReport> {
    const entries = await this.readRun();
    const plan = visitorFlushPlanOf(entries, now, VISITOR_FLUSH_STORE_EVENT_BUDGET);
    for (const sessions of chunksOf(plan.sessions, VISITOR_FLUSH_BATCH)) {
      await this.ports.rows.upsertSessions(ctx, sessions);
    }
    const kept = new Set(plan.events.map((event) => event.streamId));
    await this.remove(entries.filter((entry) => !kept.has(entry.streamId)).map((entry) => entry.streamId));
    for (const events of chunksOf(plan.events, VISITOR_FLUSH_BATCH)) {
      await this.ports.rows.insertEvents(ctx, events);
      await this.remove(events.map((event) => event.streamId));
    }
    this.ports.drops.dropped('store_budget', plan.overBudget);
    this.ports.flow.visitorsFlushed('written', plan.events.length);
    this.ports.flow.visitorsFlushed('dropped', plan.unwritable);
    this.ports.flow.visitorsFlushed('over_budget', plan.overBudget);
    return { written: plan.events.length, dropped: plan.unwritable, overBudget: plan.overBudget };
  }

  private async readRun(): Promise<BufferedVisit[]> {
    const entries: BufferedVisit[] = [];
    let after: string | null = null;
    for (let batch = 0; batch < VISITOR_FLUSH_MAX_BATCHES; batch += 1) {
      const page = await this.ports.drain.oldest(VISITOR_FLUSH_BATCH, after);
      entries.push(...page);
      const last = page.at(-1);
      if (page.length < VISITOR_FLUSH_BATCH || last === undefined) break;
      after = last.streamId;
    }
    return entries;
  }

  private async remove(streamIds: readonly string[]): Promise<void> {
    for (const ids of chunksOf(streamIds, VISITOR_FLUSH_BATCH)) await this.ports.drain.remove(ids);
  }
}

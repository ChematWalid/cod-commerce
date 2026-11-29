import type { AbandonedBusinessDirectoryPort } from '../domain/ports/abandoned-checkout-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { PurgeCursorPort } from '../domain/ports/purge-cursor.port';
import type { VisitorSessionPurgePort } from '../domain/ports/visitor.port';
import {
  VISITOR_SESSION_PURGE_BATCH_SIZE,
  VISITOR_SESSION_PURGE_BUSINESS_PAGE,
  VISITOR_SESSION_PURGE_TASK_ID,
  VISITOR_SESSION_RETAIN_DAYS,
} from '../domain/visitor-constants';
import { type PurgeOutcome, type PurgeRun, rotatingPurge } from './rotating-purge';

const MS_PER_DAY = 86_400_000;

/** What the purge reads and deletes through: tenancy's business ids, the session rows and its resume cursor. */
export interface VisitorSessionPurgePorts {
  readonly sessions: VisitorSessionPurgePort;
  readonly businesses: AbandonedBusinessDirectoryPort;
  readonly cursor: PurgeCursorPort;
}

/** One purge run: the instant it is for, when it must stop, and the clock it reads between batches. */
export type VisitorSessionPurgeRun = PurgeRun;

/** What a purge run did: rows deleted, and 1 when the deadline stopped it before the end. */
export type VisitorSessionPurgeOutcome = PurgeOutcome;

/**
 * The `visitor_session` retention (D3483, pattern of the abandoned-checkout purge, D3469): every business's sessions
 * whose device was last seen more than 90 days ago, deleted through the tenant gate in short batches, checking the
 * deadline before each one, each run starting after the business the previous one stopped at (#357). Safe to run late
 * and twice.
 */
export class VisitorSessionPurgeService {
  constructor(private readonly ports: VisitorSessionPurgePorts) {}

  /** Deletes the expired sessions of every business until done or until `run.deadline` (then `unfinished: 1`). */
  purge(ctx: OperationContext, run: VisitorSessionPurgeRun): Promise<VisitorSessionPurgeOutcome> {
    const cutoff = new Date(run.now.getTime() - VISITOR_SESSION_RETAIN_DAYS * MS_PER_DAY);
    return rotatingPurge(
      ctx,
      this.ports,
      {
        taskId: VISITOR_SESSION_PURGE_TASK_ID,
        pageSize: VISITOR_SESSION_PURGE_BUSINESS_PAGE,
        batchSize: VISITOR_SESSION_PURGE_BATCH_SIZE,
        deleteBatch: (businessId) =>
          this.ports.sessions.deleteSeenBefore(ctx, businessId, cutoff, VISITOR_SESSION_PURGE_BATCH_SIZE),
      },
      run,
    );
  }
}

import type { AbandonedBusinessDirectoryPort } from '../domain/ports/abandoned-checkout-store.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { VisitorSessionPurgePort } from '../domain/ports/visitor.port';
import {
  VISITOR_SESSION_PURGE_BATCH_SIZE,
  VISITOR_SESSION_PURGE_BUSINESS_PAGE,
  VISITOR_SESSION_RETAIN_DAYS,
} from '../domain/visitor-constants';

const MS_PER_DAY = 86_400_000;

/** What the purge reads and deletes through: tenancy's business ids and the session rows. */
export interface VisitorSessionPurgePorts {
  readonly sessions: VisitorSessionPurgePort;
  readonly businesses: AbandonedBusinessDirectoryPort;
}

/** One purge run: the instant it is for, when it must stop, and the clock it reads between batches. */
export interface VisitorSessionPurgeRun {
  readonly now: Date;
  readonly deadline: Date;
  readonly clock: () => Date;
}

/** What a purge run did: rows deleted, and 1 when the deadline stopped it before the end. */
export interface VisitorSessionPurgeOutcome {
  deleted: number;
  unfinished: number;
}

/** One business's share of a run, and the outcome it adds to. */
interface BusinessPurge {
  readonly businessId: string;
  readonly cutoff: Date;
  readonly run: VisitorSessionPurgeRun;
  readonly progress: VisitorSessionPurgeOutcome;
}

/**
 * The `visitor_session` retention (D3483, pattern of the abandoned-checkout purge, D3469): every business's sessions
 * whose device was last seen more than 90 days ago, deleted through the tenant gate in short batches, checking the
 * deadline before each one. Safe to run late and twice.
 */
export class VisitorSessionPurgeService {
  constructor(private readonly ports: VisitorSessionPurgePorts) {}

  /** Deletes the expired sessions of every business until done or until `run.deadline` (then `unfinished: 1`). */
  async purge(ctx: OperationContext, run: VisitorSessionPurgeRun): Promise<VisitorSessionPurgeOutcome> {
    const cutoff = new Date(run.now.getTime() - VISITOR_SESSION_RETAIN_DAYS * MS_PER_DAY);
    const progress = { deleted: 0, unfinished: 0 };
    let after: string | undefined;
    for (;;) {
      const page = await this.ports.businesses.businessIdsAfter(ctx, after, VISITOR_SESSION_PURGE_BUSINESS_PAGE);
      for (const businessId of page) {
        if (!(await this.purgeBusiness(ctx, { businessId, cutoff, run, progress }))) return progress;
      }
      if (page.length < VISITOR_SESSION_PURGE_BUSINESS_PAGE) return progress;
      after = page.at(-1);
    }
  }

  /** One business's expired rows until a batch selects less than a page; false when the deadline came first. */
  private async purgeBusiness(ctx: OperationContext, job: BusinessPurge): Promise<boolean> {
    const { businessId, cutoff, run, progress } = job;
    for (;;) {
      if (run.clock() >= run.deadline) {
        progress.unfinished = 1;
        return false;
      }
      const batch = await this.ports.sessions.deleteSeenBefore(
        ctx,
        businessId,
        cutoff,
        VISITOR_SESSION_PURGE_BATCH_SIZE,
      );
      progress.deleted += batch.deleted;
      if (batch.selected < VISITOR_SESSION_PURGE_BATCH_SIZE) return true;
    }
  }
}

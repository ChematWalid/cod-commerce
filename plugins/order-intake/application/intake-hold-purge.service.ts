import {
  INTAKE_HOLD_PURGE_BATCH_SIZE,
  INTAKE_HOLD_PURGE_BUSINESS_PAGE,
  INTAKE_HOLD_PURGE_TASK_ID,
} from '../domain/constants';
import type { AbandonedBusinessDirectoryPort } from '../domain/ports/abandoned-checkout-store.port';
import type { IntakeHoldPurgePort } from '../domain/ports/intake-hold-purge.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { PurgeCursorPort } from '../domain/ports/purge-cursor.port';
import { type PurgeOutcome, type PurgeRun, rotatingPurge } from './rotating-purge';

/** What the purge reads and deletes through: tenancy's business ids, the hold rows and its resume cursor. */
export interface IntakeHoldPurgePorts {
  readonly holds: IntakeHoldPurgePort;
  readonly businesses: AbandonedBusinessDirectoryPort;
  readonly cursor: PurgeCursorPort;
}

/**
 * The `intake_hold` retention (D4515): every business's holds past their `expiresAt` (30 days after the hold), deleted
 * through the tenant gate in short batches until done or the deadline. Safe to run late and twice. A hold's
 * `on_hold` abandoned checkout is left as it is: it ages out with the abandoned retention.
 */
export class IntakeHoldPurgeService {
  constructor(private readonly ports: IntakeHoldPurgePorts) {}

  /** Deletes the expired holds of every business until done or until `run.deadline` (then `unfinished: 1`). */
  purge(ctx: OperationContext, run: PurgeRun): Promise<PurgeOutcome> {
    return rotatingPurge(
      ctx,
      this.ports,
      {
        taskId: INTAKE_HOLD_PURGE_TASK_ID,
        pageSize: INTAKE_HOLD_PURGE_BUSINESS_PAGE,
        batchSize: INTAKE_HOLD_PURGE_BATCH_SIZE,
        deleteBatch: (businessId) =>
          this.ports.holds.deleteExpired(ctx, businessId, run.now, INTAKE_HOLD_PURGE_BATCH_SIZE),
      },
      run,
    );
  }
}

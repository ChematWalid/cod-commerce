import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { AssignmentFlag, ReclaimSignals } from '../domain/ports/reclaim.port';

const LOG_CONTEXT = 'DistributionReclaim';

/**
 * {@link ReclaimSignals} as structured log lines (D4420): codes and ids, never an error's message (it may carry values).
 * shortcut: logs only, no counters yet; Task 8 adds `distribution.reclaims` and `distribution.flags` beside them.
 */
@Injectable()
export class LoggedReclaimSignals implements ReclaimSignals {
  reclaimed({ outcome }: { readonly outcome: 'moved' | 'kept' }): void {
    Logger.info(JSON.stringify({ event: 'distribution.reclaimed', outcome }), LOG_CONTEXT);
  }

  flagged(flag: AssignmentFlag): void {
    Logger.warn(JSON.stringify({ event: 'distribution.flagged', ...flag }), LOG_CONTEXT);
  }

  reclaimFailed({ businessId, codOrderId, error }: Parameters<ReclaimSignals['reclaimFailed']>[0]): void {
    const errorClass = error instanceof Error ? error.name : typeof error;
    const code = error instanceof Error && 'code' in error && typeof error.code === 'string' ? error.code : null;
    Logger.error(
      JSON.stringify({ event: 'distribution.reclaim.failed', businessId, codOrderId, errorClass, code }),
      LOG_CONTEXT,
    );
  }
}

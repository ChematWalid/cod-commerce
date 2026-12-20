import { Injectable } from '@nestjs/common';
import { Logger } from '@vendure/core';
import type { DistributionSignals, ManualAssignSignals } from '../domain/ports/signals.port';

const LOG_CONTEXT = 'Distribution';

/**
 * {@link DistributionSignals} as structured log lines (D4420), codes only.
 * shortcut: logs only, no counters yet; Task 8 adds the `distribution` meter beside them.
 */
@Injectable()
export class LoggedDistributionSignals implements DistributionSignals, ManualAssignSignals {
  assigned(event: Parameters<DistributionSignals['assigned']>[0]): void {
    Logger.info(JSON.stringify({ event: 'distribution.assigned', ...event }), LOG_CONTEXT);
  }

  unassignedLeft({ mode, skips }: Parameters<DistributionSignals['unassignedLeft']>[0]): void {
    Logger.info(JSON.stringify({ event: 'distribution.unassigned-left', mode, skips: skipCounts(skips) }), LOG_CONTEXT);
  }

  assignFailed({ orderId, error }: Parameters<ManualAssignSignals['assignFailed']>[0]): void {
    Logger.error(JSON.stringify({ event: 'distribution.manual-assign.failed', orderId, error }), LOG_CONTEXT);
  }
}

/** How many members each reason passed over: a closed set of keys, whatever the team's size. */
function skipCounts(skips: readonly string[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const reason of skips) counts[reason] = (counts[reason] ?? 0) + 1;
  return counts;
}

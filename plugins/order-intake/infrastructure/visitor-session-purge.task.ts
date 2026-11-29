import { catchUpTask } from '@cod/plugin-platform-jobs';
import { RequestContextService, type ScheduledTask } from '@vendure/core';
import { VisitorSessionPurgeService } from '../application/visitor-session-purge.service';
import { asOperationContext } from '../domain/ports/operation-context.port';
import {
  VISITOR_SESSION_PURGE_BUDGET_MS,
  VISITOR_SESSION_PURGE_SCHEDULE,
  VISITOR_SESSION_PURGE_TASK_ID,
  VISITOR_SESSION_PURGE_TIMEOUT_MS,
} from '../domain/visitor-constants';

/**
 * Every ten minutes (#355): deletes the visitor sessions whose device was last seen more than 90 days ago, in every
 * business (D3483), for at most `VISITOR_SESSION_PURGE_BUDGET_MS`; a run cut short leaves the rest to the next one,
 * which starts after the business it reached (#357).
 */
export const visitorSessionPurgeTask: ScheduledTask = catchUpTask({
  id: VISITOR_SESSION_PURGE_TASK_ID,
  schedule: VISITOR_SESSION_PURGE_SCHEDULE,
  description: 'Deletes visitor sessions not seen for 90 days',
  timeoutMs: VISITOR_SESSION_PURGE_TIMEOUT_MS,
  async run(injector, now) {
    const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
    const deadline = new Date(now.getTime() + VISITOR_SESSION_PURGE_BUDGET_MS);
    const run = { now, deadline, clock: () => new Date() };
    return { ...(await injector.get(VisitorSessionPurgeService).purge(asOperationContext(ctx), run)) };
  },
});

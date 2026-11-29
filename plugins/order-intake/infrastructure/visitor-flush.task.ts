import { catchUpTask } from '@cod/plugin-platform-jobs';
import { RequestContextService, type RuntimeVendureConfig, type ScheduledTask } from '@vendure/core';
import { VisitorFlushService } from '../application/visitor-flush.service';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { VISITOR_FLUSH_SCHEDULE, VISITOR_FLUSH_TASK_ID, VISITOR_FLUSH_TIMEOUT_MS } from '../domain/visitor-constants';
import { visitorSessionPurgeTask } from './visitor-session-purge.task';

/** Every 30 seconds: drains the beacon stream into `visitor_event` and `visitor_session` (D3417). */
export const visitorFlushTask: ScheduledTask = catchUpTask({
  id: VISITOR_FLUSH_TASK_ID,
  schedule: VISITOR_FLUSH_SCHEDULE,
  description: 'Writes buffered storefront visits to visitor_event and visitor_session',
  timeoutMs: VISITOR_FLUSH_TIMEOUT_MS,
  async run(injector, now) {
    const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
    return injector.get(VisitorFlushService).flush(asOperationContext(ctx), now);
  },
});

/** The visitor tasks: the 30-second flush and the daily session purge (D3483). */
const VISITOR_TASKS: readonly ScheduledTask[] = [visitorFlushTask, visitorSessionPurgeTask];

/** Registers the visitor tasks once each, replacing earlier registrations of the same ids. */
export function configureVisitorTasks(config: RuntimeVendureConfig): RuntimeVendureConfig {
  const ids = new Set(VISITOR_TASKS.map((task) => task.id));
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => !ids.has(task.id)),
    ...VISITOR_TASKS,
  ];
  return config;
}

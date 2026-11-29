import { catchUpTask } from '@cod/plugin-platform-jobs';
import { RequestContextService, type RuntimeVendureConfig, type ScheduledTask } from '@vendure/core';
import { VisitorFlushService } from '../application/visitor-flush.service';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { VISITOR_FLUSH_SCHEDULE, VISITOR_FLUSH_TASK_ID, VISITOR_FLUSH_TIMEOUT_MS } from '../domain/visitor-constants';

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

/** Registers {@link visitorFlushTask} once, replacing an earlier registration of the same id. */
export function configureVisitorFlush(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== VISITOR_FLUSH_TASK_ID),
    visitorFlushTask,
  ];
  return config;
}

import { catchUpTask } from '@cod/plugin-platform-jobs';
import { ReadinessService } from '@cod/plugin-platform-health';
import { RequestContextService, type RuntimeVendureConfig, type ScheduledTask } from '@vendure/core';
import { IntakeSpoolReplayService } from '../application/intake-spool-replay.service';
import { asOperationContext } from '../domain/ports/operation-context.port';
import {
  INTAKE_SPOOL_REPLAY_BUDGET_MS,
  INTAKE_SPOOL_REPLAY_SCHEDULE,
  INTAKE_SPOOL_REPLAY_TASK_ID,
  INTAKE_SPOOL_REPLAY_TIMEOUT_MS,
} from '../domain/spool-constants';

/** What a run reports when `/readyz` is not green: nothing was read. */
const NOT_READY = { notReady: 1 };

/**
 * Every 30 seconds, once this process's readiness probe (`/readyz`: Postgres, Valkey, migrations) is green: replays the
 * intake spool through the intake for at most `INTAKE_SPOOL_REPLAY_BUDGET_MS` (D3424, system-design §2.2). While a
 * dependency is down the run reads nothing, so an outage never turns spooled submits into failed replays.
 */
export const intakeSpoolReplayTask: ScheduledTask = catchUpTask({
  id: INTAKE_SPOOL_REPLAY_TASK_ID,
  schedule: INTAKE_SPOOL_REPLAY_SCHEDULE,
  description: 'Replays submits the intake spooled while Postgres was unreachable',
  timeoutMs: INTAKE_SPOOL_REPLAY_TIMEOUT_MS,
  async run(injector, now) {
    const readiness = await injector.get(ReadinessService).check();
    if (readiness.status !== 'ready') return NOT_READY;
    const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
    const run = { deadline: new Date(now.getTime() + INTAKE_SPOOL_REPLAY_BUDGET_MS), clock: () => new Date() };
    return { ...(await injector.get(IntakeSpoolReplayService).replay(asOperationContext(ctx), run)) };
  },
});

/** Registers {@link intakeSpoolReplayTask} once, replacing an earlier registration of the same id. */
export function configureIntakeSpoolReplay(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== INTAKE_SPOOL_REPLAY_TASK_ID),
    intakeSpoolReplayTask,
  ];
  return config;
}

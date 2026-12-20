import { catchUpTask } from '@cod/plugin-platform-jobs';
import { RequestContextService, type RuntimeVendureConfig, type ScheduledTask } from '@vendure/core';
import { IntakeHoldPurgeService } from '../application/intake-hold-purge.service';
import {
  INTAKE_HOLD_PURGE_BUDGET_MS,
  INTAKE_HOLD_PURGE_SCHEDULE,
  INTAKE_HOLD_PURGE_TASK_ID,
  INTAKE_HOLD_PURGE_TIMEOUT_MS,
} from '../domain/constants';
import { asOperationContext } from '../domain/ports/operation-context.port';

/** Daily: deletes the holds past their `expiresAt` in every business (D4515), for at most the budget. */
export const intakeHoldPurgeTask: ScheduledTask = catchUpTask({
  id: INTAKE_HOLD_PURGE_TASK_ID,
  schedule: INTAKE_HOLD_PURGE_SCHEDULE,
  description: 'Deletes held intakes past their 30-day expiry',
  timeoutMs: INTAKE_HOLD_PURGE_TIMEOUT_MS,
  async run(injector, now) {
    const ctx = await injector.get(RequestContextService).create({ apiType: 'admin' });
    const deadline = new Date(now.getTime() + INTAKE_HOLD_PURGE_BUDGET_MS);
    const run = { now, deadline, clock: () => new Date() };
    return { ...(await injector.get(IntakeHoldPurgeService).purge(asOperationContext(ctx), run)) };
  },
});

/** Registers {@link intakeHoldPurgeTask} once, replacing an earlier registration of the same id. */
export function configureIntakeHoldPurge(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter((task) => task.id !== INTAKE_HOLD_PURGE_TASK_ID),
    intakeHoldPurgeTask,
  ];
  return config;
}

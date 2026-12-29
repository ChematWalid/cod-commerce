import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { RuntimeVendureConfig, ScheduledTask } from '@vendure/core';
import { HOLD_CHECK_SCHEDULE, HOLD_CHECK_TASK_ID, HOLD_CHECK_TIMEOUT_MS } from '../../domain/constants';
import { checkHolds } from './hold-check';
import { HoldFiguresReader } from './hold-figures.reader';

export const holdCheckTask: ScheduledTask = catchUpTask({
  id: HOLD_CHECK_TASK_ID,
  schedule: HOLD_CHECK_SCHEDULE,
  description: 'Compares the held units of every counted product with what the open orders hold',
  timeoutMs: HOLD_CHECK_TIMEOUT_MS,
  run: (injector) => checkHolds(injector.get(HoldFiguresReader)),
});

export function configureHoldCheck(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter(({ id }) => id !== HOLD_CHECK_TASK_ID),
    holdCheckTask,
  ];
  return config;
}

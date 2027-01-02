import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { RuntimeVendureConfig, ScheduledTask } from '@vendure/core';
import { ProcessDueExpensesService } from '../../application/costs/process-due-expenses.service';
import {
  EXPENSES_PROCESS_DUE_SCHEDULE,
  EXPENSES_PROCESS_DUE_TASK_ID,
  EXPENSES_PROCESS_DUE_TIMEOUT_MS,
} from '../../domain/constants';

export const expensesProcessDueTask: ScheduledTask = catchUpTask({
  id: EXPENSES_PROCESS_DUE_TASK_ID,
  schedule: EXPENSES_PROCESS_DUE_SCHEDULE,
  description: 'Books the costs that fall due, and those of missed days',
  timeoutMs: EXPENSES_PROCESS_DUE_TIMEOUT_MS,
  run: async (injector, now) => ({ ...(await injector.get(ProcessDueExpensesService).run(now)) }),
});

export function configureExpensesProcessDue(config: RuntimeVendureConfig): RuntimeVendureConfig {
  config.schedulerOptions.tasks = [
    ...config.schedulerOptions.tasks.filter(({ id }) => id !== EXPENSES_PROCESS_DUE_TASK_ID),
    expensesProcessDueTask,
  ];
  return config;
}

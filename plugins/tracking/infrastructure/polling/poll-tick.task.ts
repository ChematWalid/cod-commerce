import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { ScheduledTask } from '@vendure/core';
import { PollTickService } from '../../application/poll-tick.service';

/** Every five minutes: starts the poll of each account whose carrier sends no webhooks (ADR 0013). */
export const carrierPollTickTask: ScheduledTask = catchUpTask({
  id: 'carrier-poll-tick',
  schedule: '*/5 * * * *',
  description: 'Asks the carriers that are polled where their parcels are',
  timeoutMs: 120_000,
  run: (injector, now) => injector.get(PollTickService).run(now),
});

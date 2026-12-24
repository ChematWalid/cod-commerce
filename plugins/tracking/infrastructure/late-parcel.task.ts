import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { ScheduledTask } from '@vendure/core';
import { LateScanService } from '../application/late-scan.service';

/** Hourly: marks the parcels whose stage lasted too long. */
export const lateParcelTask: ScheduledTask = catchUpTask({
  id: 'late-parcel-scan',
  schedule: '0 * * * *',
  description: 'Marks parcels that stayed at one stage longer than its threshold',
  timeoutMs: 600_000,
  run: async (injector, now) => ({ ...(await injector.get(LateScanService).run(now)) }),
});

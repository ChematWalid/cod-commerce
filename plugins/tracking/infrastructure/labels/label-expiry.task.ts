import { catchUpTask } from '@cod/plugin-platform-jobs';
import type { ScheduledTask } from '@vendure/core';
import { LabelExpiryService } from '../../application/label-expiry.service';

/** Daily at 03:40 UTC: deletes the label PDFs past their days (#637). */
export const labelExpiryTask: ScheduledTask = catchUpTask({
  id: 'label-file-expiry',
  schedule: '40 3 * * *',
  description: 'Deletes the parcel label PDFs we made once they are past their days',
  timeoutMs: 600_000,
  run: (injector, now) => injector.get(LabelExpiryService).run(now),
});

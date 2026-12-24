import { Injectable } from '@nestjs/common';
import type { FinishedLabelJob, FinishedLabelJobs } from '../../domain/ports/label-expiry.port';
import { LabelFilesAdapter } from './label-files.adapter';
import { LabelJobRepository } from './label-job.repository';
import { LabelJobScan } from './label-job.scan';

/** {@link FinishedLabelJobs}: found across businesses, forgotten in each one's own scope. */
@Injectable()
export class FinishedLabelJobsAdapter implements FinishedLabelJobs {
  constructor(
    private readonly scan: LabelJobScan,
    private readonly jobs: LabelJobRepository,
    private readonly files: LabelFilesAdapter,
  ) {}

  finishedBefore(query: Parameters<FinishedLabelJobs['finishedBefore']>[0]): Promise<FinishedLabelJob[]> {
    return this.scan.finished(query);
  }

  async forget({ id, businessId }: FinishedLabelJob): Promise<void> {
    await this.files.remove({ businessId }, id);
    await this.jobs.forget({ businessId }, id);
  }
}

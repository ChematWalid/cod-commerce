import { attemptEach } from '@cod/shared';
import files from '../domain/labels/label-files.json';
import type { FinishedLabelJob, FinishedLabelJobs, LabelExpirySignals } from '../domain/ports/label-expiry.port';

const DAY_MS = 86_400_000;
const PAGE = 100;

/** Some label files could not be deleted; each is already reported. */
export class LabelExpiryFailedError extends Error {
  constructor(failed: number) {
    super(`${String(failed)} label files could not be deleted`);
    this.name = 'LabelExpiryFailedError';
  }
}

/**
 * Deletes the label PDFs we made once they are older than their days (data): they hold buyers' names, phones and
 * addresses. It walks the jobs, one file each, so no other document of a business is ever touched; the store's own
 * expiry rules cannot tell them apart (`documents/b/<business>/labels/`). Safe to run late and twice.
 */
export class LabelExpiryService {
  constructor(
    private readonly jobs: FinishedLabelJobs,
    private readonly signals: LabelExpirySignals,
  ) {}

  /** @throws {LabelExpiryFailedError} after the whole walk when a file is left, so the run does not count as a success. */
  async run(now: Date): Promise<{ expired: number }> {
    const before = new Date(now.getTime() - files.expireAfterDays * DAY_MS);
    let expired = 0;
    try {
      await attemptEach(this.finishedBefore(before), {
        work: async (job) => {
          await this.jobs.forget(job);
          expired += 1;
        },
        failed: (job, error) => {
          this.signals.labelExpiryFailed({ businessId: job.businessId, jobId: job.id }, error);
        },
        error: (failures) => new LabelExpiryFailedError(failures),
      });
    } finally {
      this.signals.labelsExpired(expired);
    }
    return { expired };
  }

  private async *finishedBefore(before: Date): AsyncGenerator<FinishedLabelJob> {
    let page: readonly FinishedLabelJob[];
    let after: FinishedLabelJob | undefined;
    do {
      page = await this.jobs.finishedBefore({ before, limit: PAGE, after });
      yield* page;
      after = page.at(-1);
    } while (page.length === PAGE);
  }
}

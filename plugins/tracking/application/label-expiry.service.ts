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
    let failed = 0;
    let page: readonly FinishedLabelJob[];
    let after: FinishedLabelJob | undefined;
    do {
      page = await this.jobs.finishedBefore({ before, limit: PAGE, after });
      for (const job of page) {
        if (await this.forgotten(job)) expired += 1;
        else failed += 1;
      }
      after = page.at(-1);
    } while (page.length === PAGE);
    this.signals.labelsExpired(expired);
    if (failed > 0) throw new LabelExpiryFailedError(failed);
    return { expired };
  }

  private async forgotten(job: FinishedLabelJob): Promise<boolean> {
    try {
      await this.jobs.forget(job);
      return true;
    } catch (error: unknown) {
      this.signals.labelExpiryFailed({ businessId: job.businessId, jobId: job.id }, error);
      return false;
    }
  }
}

import { type LabelJobView, TRACKING_ERROR_CODES as C } from '@cod/shared';
import { OPEN_LABEL_JOBS_MAX } from '../domain/constants';
import { TrackingRefusalError } from '../domain/errors';
import type { LabelJobQueue, LabelJobs, LabelRequesters } from '../domain/ports/label-jobs.port';
import type { LabelFiles, LabelReads } from '../domain/ports/labels.port';
import type { ActionReach } from '../domain/ports/parcel-actions.port';
import type { LabelSignals } from '../domain/ports/signals.port';
import { printableLabels } from './printable-labels';

/** What {@link PrintLabelsService} works with. */
export interface PrintLabelsPorts<Ctx> {
  readonly reach: ActionReach<Ctx>;
  readonly labels: LabelReads;
  readonly requesters: LabelRequesters<Ctx>;
  readonly jobs: LabelJobs;
  readonly queue: LabelJobQueue;
  readonly files: Pick<LabelFiles, 'link'>;
  readonly signals: LabelSignals;
}

/** The request side of printing labels (D5217): what cannot be printed is refused now, the PDF is made by the worker. */
export class PrintLabelsService<Ctx> {
  constructor(private readonly ports: PrintLabelsPorts<Ctx>) {}

  /** @throws {TrackingRefusalError} as {@link printableLabels}, or `labels-busy` past the business's open jobs. */
  async start(ctx: Ctx, ids: readonly string[]): Promise<LabelJobView> {
    const { reach, labels, requesters, jobs, queue, signals } = this.ports;
    const job = await signals.labelling('queued', () =>
      reach.run(ctx, 'print', async (reached) => {
        await printableLabels(labels, reached, ids);
        // Two requests at once may both see room: one job more than the limit does no harm.
        if ((await jobs.countOpen(reached.scope)) >= OPEN_LABEL_JOBS_MAX) throw new TrackingRefusalError(C.LABELS_BUSY);
        return jobs.create(reached.scope, ids, requesters.of(ctx));
      }),
    );
    // After the commit, so the worker finds the row.
    await queue.enqueue(requesters.scopeOf(ctx), job.id);
    return { id: job.id, status: job.status, file: null, errorCode: null };
  }

  /**
   * Where the PDF stands, for the member who asked and only while they reach every order on it.
   *
   * @throws {TrackingRefusalError} `batch-not-found` for anyone else's and an unknown one alike.
   */
  async status(ctx: Ctx, id: string): Promise<LabelJobView> {
    const { reach, requesters, jobs, files } = this.ports;
    const { status, errorCode } = await reach.run(ctx, 'print', async (reached) => {
      const job = await jobs.find(reached.scope, id);
      const mine = job?.requester.userId === requesters.of(ctx).userId;
      if (job === null || !mine || (await reached.of(job.orderIds)).size !== job.orderIds.length) {
        throw new TrackingRefusalError(C.BATCH_NOT_FOUND);
      }
      return job;
    });
    const file = status === 'done' ? await files.link(requesters.scopeOf(ctx), id) : null;
    return {
      id,
      status,
      file: file === null ? null : { url: file.url, expiresAt: file.expiresAt.toISOString() },
      errorCode,
    };
  }
}

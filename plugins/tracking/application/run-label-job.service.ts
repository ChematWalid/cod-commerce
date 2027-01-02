import { TRACKING_ERROR_CODES as C, type TenantScope } from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import type { LabelJob, LabelJobs, LabelRequesters } from '../domain/ports/label-jobs.port';
import type {
  CarrierLabels,
  FetchedLabels,
  LabelFiles,
  LabelledParcel,
  LabelReads,
  LabelRenderer,
  LabelSheet,
} from '../domain/ports/labels.port';
import type { ActionReach } from '../domain/ports/parcel-actions.port';
import type { LabelSignals } from '../domain/ports/signals.port';
import { printableLabels } from './printable-labels';

const NOTHING_FETCHED: FetchedLabels = { files: new Map(), missing: null };

/** What {@link RunLabelJobService} works with. */
export interface RunLabelJobPorts<Ctx> {
  readonly reach: ActionReach<Ctx>;
  readonly labels: LabelReads;
  readonly requesters: LabelRequesters<Ctx>;
  readonly jobs: LabelJobs;
  readonly carrierLabels: CarrierLabels;
  readonly renderer: LabelRenderer;
  readonly files: Pick<LabelFiles, 'store'>;
  readonly signals: LabelSignals;
}

function sheetOf(fetched: ReadonlyMap<string, Uint8Array | null>, { label, carrierLabel }: LabelledParcel): LabelSheet {
  if (carrierLabel === null) return { label };
  const { reference } = carrierLabel.parcel;
  const carrierPdf = fetched.get(reference);
  if (carrierPdf === undefined) throw new Error(`No label was fetched for parcel ${reference}`);
  return { label, carrierPdf };
}

/** The worker side of printing labels (D5217). Safe to run twice: the job's file has one key. */
export class RunLabelJobService<Ctx> {
  constructor(private readonly ports: RunLabelJobPorts<Ctx>) {}

  /** Makes the job's PDF. A refusal ends the job; a fault is thrown for the queue to retry, and ends it on `isLast`. */
  async run(scope: TenantScope, id: string, isLast: boolean): Promise<void> {
    const { jobs, signals } = this.ports;
    const job = await jobs.find(scope, id);
    if (job === null || job.status === 'done' || job.status === 'failed') return;
    await jobs.move(scope, id, { status: 'running' });
    try {
      const missing = await signals.printing(() => this.print(scope, job, isLast));
      const isEnded = await jobs.move(scope, id, { status: 'done', ...(missing !== null && { errorCode: missing }) });
      if (isEnded) signals.labelsPrinted();
    } catch (error: unknown) {
      await this.notPrinted(scope, id, error, isLast);
      if (!(error instanceof TrackingRefusalError)) throw error;
    }
  }

  private async notPrinted(scope: TenantScope, id: string, error: unknown, isLast: boolean): Promise<void> {
    const { jobs, signals } = this.ports;
    const refusal = error instanceof TrackingRefusalError ? error.code : null;
    const isRepeated = refusal === null && !isLast;
    const failed = { status: 'failed', errorCode: refusal ?? C.LABELS_FAILED } as const;
    if (isRepeated || (await jobs.move(scope, id, failed))) signals.labelsNotPrinted(error);
  }

  /**
   * Answers why carriers' labels are missing, null when none is; when all of them are, the job is refused. The orders are
   * read again, as the requester reaches them now: a role or an order may have changed since.
   */
  private async print(
    scope: TenantScope,
    { id, orderIds, requester }: LabelJob,
    isLast: boolean,
  ): Promise<TrackingRefusalError['code'] | null> {
    const { reach, labels, requesters, carrierLabels, renderer, files } = this.ports;
    const ctx = await requesters.contextOf(scope, requester);
    if (ctx === undefined) throw new TrackingRefusalError(C.NOT_FOUND);
    const parcels = await reach.run(ctx, 'print', (reached) => printableLabels(labels, reached, orderIds));
    // Outside the transaction: fetching, drawing and storing take their time and need no row.
    const theirs = parcels.flatMap(({ carrierLabel }) => carrierLabel ?? []);
    const fetched = theirs.length === 0 ? NOTHING_FETCHED : await carrierLabels.fetch(scope, theirs, isLast);
    const { pdf, refused } = await renderer.render(parcels.map((parcel) => sheetOf(fetched.files, parcel)));
    const missing = refused === 0 ? null : (fetched.missing ?? C.CARRIER_LABEL_UNAVAILABLE);
    if (missing !== null && refused === parcels.length) throw new TrackingRefusalError(missing);
    await files.store(scope, id, pdf);
    return missing;
  }
}

import { type LabelFile, TRACKING_ERROR_CODES as C } from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import type { ParcelLabel } from '../domain/labels/label-model';
import type { LabelFiles, LabelledParcel, LabelReads, LabelRenderer } from '../domain/ports/labels.port';
import type { ActionReach } from '../domain/ports/parcel-actions.port';
import type { LabelSignals } from '../domain/ports/signals.port';

function printable(parcel: LabelledParcel | undefined): ParcelLabel {
  if (parcel === undefined) throw new TrackingRefusalError(C.NOT_FOUND);
  if (parcel.dispatching) throw new TrackingRefusalError(C.PARCEL_BUSY);
  // shortcut: a carrier's own label is refused, until P5.S4 fetches and merges them in the `documents` job (D5207)
  if (parcel.carrierPrints) throw new TrackingRefusalError(C.CARRIER_LABEL_UNAVAILABLE);
  return parcel.label;
}

/** What {@link PrintLabelsService} works with. */
export interface PrintLabelsPorts<Ctx> {
  readonly reach: ActionReach<Ctx>;
  readonly labels: LabelReads;
  readonly renderer: LabelRenderer;
  readonly files: LabelFiles;
  readonly signals: LabelSignals;
}

/** Our own labels of several parcels in one PDF, all or none (D5207). */
export class PrintLabelsService<Ctx> {
  constructor(private readonly ports: PrintLabelsPorts<Ctx>) {}

  /** @throws {TrackingRefusalError} when an order is out of reach, has no dispatched parcel, or its carrier prints. */
  print(ctx: Ctx, ids: readonly string[]): Promise<LabelFile> {
    return this.ports.signals.labelling(() => this.printed(ctx, ids));
  }

  private async printed(ctx: Ctx, ids: readonly string[]): Promise<LabelFile> {
    const { scope, labels } = await this.ports.reach.run(ctx, 'print', async (reached) => {
      const found = await reached.of(ids);
      if (found.size !== ids.length) throw new TrackingRefusalError(C.NOT_FOUND);
      const parcels = await this.ports.labels.of(reached.scope, ids);
      return { scope: reached.scope, labels: ids.map((id) => printable(parcels.get(id))) };
    });
    // Outside the transaction: drawing and storing take their time and need no row.
    const { url, expiresAt } = await this.ports.files.store(scope, await this.ports.renderer.render(labels));
    return { url, expiresAt: expiresAt.toISOString() };
  }
}

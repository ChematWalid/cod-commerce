import { TERMINAL_TRACKING_STATUSES, TRACKING_ERROR_CODES as C, type TrackingStatus } from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import { orderLeftOpen } from '../domain/parcel-action-rules';
import type { StaffParcels, TrackedOrder, TrackingGrants, TrackingReads } from '../domain/ports/tracking-reads.port';

/**
 * A member moving a parcel nobody else reports, a private courier's or one whose carrier tells no more (D5127): the
 * same event path as a carrier's, under the permission of the route.
 */
export class ParcelStatusService<Ctx> {
  constructor(
    private readonly reads: TrackingReads<Ctx>,
    private readonly parcels: StaffParcels<Ctx>,
  ) {}

  /**
   * The courier handed it over. On a parcel already delivered whose order stayed open, whoever reported it, the order
   * follows (#636).
   *
   * @throws {TrackingRefusalError} as {@link set}, or `order-not-closable`.
   */
  async deliver(ctx: Ctx, codOrderId: string): Promise<void> {
    const { row } = await this.permitted(ctx, codOrderId, 'deliver');
    return orderLeftOpen(row)
      ? this.parcels.closeOrder(ctx, codOrderId)
      : this.set(ctx, codOrderId, 'delivered', 'deliver');
  }

  /** @throws {TrackingRefusalError} not found, not manual, finished or busy. */
  async set(ctx: Ctx, codOrderId: string, status: TrackingStatus, needs: keyof TrackingGrants): Promise<void> {
    const found = await this.permitted(ctx, codOrderId, needs);
    const stage = found.row.trackingStatus;
    if (stage !== null && TERMINAL_TRACKING_STATUSES.includes(stage)) throw new TrackingRefusalError(C.PARCEL_FINISHED);
    const outcome = await this.parcels.set(ctx, codOrderId, status);
    if (outcome === 'not-manual') throw new TrackingRefusalError(C.NOT_MANUAL_CARRIER);
    if (outcome === 'busy') throw new TrackingRefusalError(C.PARCEL_BUSY);
    // Another member ended it, or took it back, while this request waited for its lock.
    if (outcome === 'after-terminal' || outcome === 'inactive') throw new TrackingRefusalError(C.PARCEL_FINISHED);
  }

  /** Out of reach and not permitted on the parcel's store read the same: not found (ADR 0002). */
  private async permitted(ctx: Ctx, codOrderId: string, needs: keyof TrackingGrants): Promise<TrackedOrder> {
    const found = await this.reads.one(ctx, codOrderId);
    if (found === null || !(await this.reads.grants(ctx, found.row))[needs]) {
      throw new TrackingRefusalError(C.NOT_FOUND);
    }
    return found;
  }
}

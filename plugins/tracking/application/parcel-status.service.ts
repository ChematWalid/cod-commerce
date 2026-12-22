import { TERMINAL_TRACKING_STATUSES, TRACKING_ERROR_CODES as C, type TrackingStatus } from '@cod/shared';
import { TrackingRefusalError } from '../domain/errors';
import type { StaffParcels, TrackedOrder, TrackingGrants, TrackingReads } from '../domain/ports/tracking-reads.port';

/**
 * A member moving a parcel their carrier never reports (a private courier): the same event path as a carrier's, under
 * the permission of the route.
 */
export class ParcelStatusService<Ctx> {
  constructor(
    private readonly reads: TrackingReads<Ctx>,
    private readonly parcels: StaffParcels<Ctx>,
  ) {}

  /** @throws {TrackingRefusalError} not found, not manual, finished or busy. */
  async set(ctx: Ctx, codOrderId: string, status: TrackingStatus, needs: keyof TrackingGrants): Promise<void> {
    const found = await this.permitted(ctx, codOrderId, needs);
    if (!found.capabilities.manualStatus) throw new TrackingRefusalError(C.NOT_MANUAL_CARRIER);
    const stage = found.row.trackingStatus;
    if (stage !== null && TERMINAL_TRACKING_STATUSES.includes(stage)) throw new TrackingRefusalError(C.PARCEL_FINISHED);
    if ((await this.parcels.set(ctx, codOrderId, status)) === 'busy') throw new TrackingRefusalError(C.PARCEL_BUSY);
  }

  /** Out of reach and not permitted on the parcel's store read the same: not found (ADR 0002). */
  private async permitted(ctx: Ctx, codOrderId: string, needs: keyof TrackingGrants): Promise<TrackedOrder> {
    const found = await this.reads.one(ctx, codOrderId);
    if (found === null || !(await this.reads.grants(ctx, found.row.storeId))[needs]) {
      throw new TrackingRefusalError(C.NOT_FOUND);
    }
    return found;
  }
}

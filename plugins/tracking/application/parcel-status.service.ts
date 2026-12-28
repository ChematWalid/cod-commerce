import {
  type CarrierTrackingStatus,
  type CorrectParcelEndBody,
  isParcelEnd,
  type LostParcelBody,
  type ParcelEventOutcome,
  TRACKING_ERROR_CODES as C,
} from '@cod/shared';
import { ReturnsContradictedError, TrackingRefusalError } from '../domain/errors';
import { lostAtOf } from '../domain/loss';
import { orderLeftOpen } from '../domain/parcel-action-rules';
import type { StaffParcels, TrackedOrder, TrackingGrants, TrackingReads } from '../domain/ports/tracking-reads.port';

type Refusal = ConstructorParameters<typeof TrackingRefusalError>[0];

const REFUSAL_OF: Readonly<Partial<Record<ParcelEventOutcome, Refusal>>> = {
  'not-manual': C.NOT_MANUAL_CARRIER,
  busy: C.PARCEL_BUSY,
  'after-terminal': C.PARCEL_FINISHED,
  inactive: C.PARCEL_FINISHED,
  'order-delivered': C.ORDER_MARKED_DELIVERED,
  'order-not-shipped': C.ORDER_NOT_SHIPPED,
  'before-dispatch': C.LOST_DATE_INVALID,
};

function refuseUnmoved(outcome: ParcelEventOutcome): void {
  const code = REFUSAL_OF[outcome];
  if (code !== undefined) throw new TrackingRefusalError(code);
}

export class ParcelStatusService<Ctx> {
  constructor(
    private readonly reads: TrackingReads<Ctx>,
    private readonly parcels: StaffParcels<Ctx>,
    private readonly now: () => Date,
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

  async set(ctx: Ctx, codOrderId: string, status: CarrierTrackingStatus, needs: keyof TrackingGrants): Promise<void> {
    await this.movable(ctx, codOrderId, needs);
    refuseUnmoved(await this.parcels.set(ctx, codOrderId, status));
  }

  async markLost(ctx: Ctx, codOrderId: string, { reason, lostAt: day }: LostParcelBody): Promise<void> {
    await this.movable(ctx, codOrderId, 'markLost');
    refuseUnmoved(await this.parcels.markLost(ctx, codOrderId, { reason, lostAt: this.lostOn(day) }));
  }

  /** @throws {TrackingRefusalError} as `CorrectParcelEndService.correct` does; nothing is written then. */
  async correctEnd(ctx: Ctx, codOrderId: string, body: CorrectParcelEndBody): Promise<void> {
    const { row } = await this.permitted(ctx, codOrderId, 'correctEnd');
    if (body.to === 'lost') await this.permitted(ctx, codOrderId, 'markLost');
    const { reverseReturns } = await this.reads.grants(ctx, row);
    const { endId, to, reason = null, lostAt, reverseReturnIds = [] } = body;
    const asked = { codOrderId, endId, to, reason, lostAt: lostAt === undefined ? null : this.lostOn(lostAt) };
    try {
      await this.parcels.correctEnd(ctx, { ...asked, reverseReturnIds: reverseReturns ? reverseReturnIds : [] });
    } catch (error: unknown) {
      if (!(error instanceof ReturnsContradictedError)) throw error;
      throw new ReturnsContradictedError(error.returns, reverseReturns);
    }
  }

  private lostOn(day: string): Date {
    const lostAt = lostAtOf(day, this.now());
    if (lostAt === null) throw new TrackingRefusalError(C.LOST_DATE_INVALID);
    return lostAt;
  }

  private async movable(ctx: Ctx, codOrderId: string, needs: keyof TrackingGrants): Promise<void> {
    const { row } = await this.permitted(ctx, codOrderId, needs);
    if (row.trackingStatus !== null && isParcelEnd(row.trackingStatus)) {
      throw new TrackingRefusalError(C.PARCEL_FINISHED);
    }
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

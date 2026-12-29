import { ParcelRepository } from '@cod/plugin-carriers';
import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import {
  type CarrierTrackingStatus,
  isLockConflict,
  MOVE_CONFLICT_CODE,
  type ParcelEventOutcome,
  type TenantScope,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { ApplyParcelEventService } from '../application/apply-parcel-event.service';
import { CorrectParcelEndService } from '../application/correct-parcel-end.service';
import { CloseDeliveredOrderService } from '../application/close-delivered-order.service';
import type { AskedCorrection } from '../domain/end-correction';
import { TrackingRefusalError } from '../domain/errors';
import type { ParcelLoss } from '../domain/loss';
import type { StaffParcels } from '../domain/ports/tracking-reads.port';
import { ParcelEndRepository } from './parcel-end.repository';

async function refusingConflicts<T>(work: Promise<T>): Promise<T> {
  try {
    return await work;
  } catch (error: unknown) {
    throw isLockConflict(error) ? new TrackingRefusalError(MOVE_CONFLICT_CODE) : error;
  }
}

/** {@link StaffParcels} over the one event path. */
@Injectable()
export class StaffParcelsAdapter implements StaffParcels<RequestContext> {
  // eslint-disable-next-line max-params -- Nest injection: one argument per collaborator
  constructor(
    private readonly parcels: ParcelRepository,
    private readonly events: ApplyParcelEventService,
    private readonly administrators: AdministratorService,
    private readonly closing: CloseDeliveredOrderService,
    private readonly corrections: CorrectParcelEndService,
    private readonly ends: ParcelEndRepository,
  ) {}

  async closeOrder(ctx: RequestContext, codOrderId: string): Promise<void> {
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    await refusingConflicts(this.closing.close(scope, codOrderId, await this.actorOf(ctx)));
  }

  async set(ctx: RequestContext, codOrderId: string, status: CarrierTrackingStatus): Promise<ParcelEventOutcome> {
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    const live = await this.liveOf(scope, codOrderId);
    if (live === undefined) return 'inactive';
    const corrected = (await this.ends.correctionsOf(scope, live.id)).at(-1)?.id ?? '0';
    const key = `staff:${status}:${String(live.lastEventAt?.getTime() ?? 0)}:${corrected}`;
    const said = { parcelId: live.id, status, rawStatus: null, occurredAt: new Date(), eventKey: key } as const;
    const actorId = await this.actorOf(ctx);
    return refusingConflicts(this.events.apply(scope, { ...said, source: 'staff', actorId }));
  }

  async markLost(ctx: RequestContext, codOrderId: string, loss: ParcelLoss): Promise<ParcelEventOutcome> {
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    const live = await this.liveOf(scope, codOrderId);
    if (live === undefined) return 'inactive';
    const actorId = await this.actorOf(ctx);
    return refusingConflicts(this.events.markLost(scope, { ...loss, parcelId: live.id, actorId }));
  }

  async correctEnd(ctx: RequestContext, asked: Omit<AskedCorrection, 'actorId'>): Promise<void> {
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    const actorId = await this.actorOf(ctx);
    await refusingConflicts(this.corrections.correct(scope, { ...asked, actorId }));
  }

  private async liveOf(scope: TenantScope, codOrderId: string) {
    return (await this.parcels.ofOrders(scope, [codOrderId])).find(({ state }) => state === 'dispatched');
  }

  /** The order's history names the administrator, as every staff move does. */
  private async actorOf(ctx: RequestContext): Promise<number | null> {
    const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId ?? '');
    return (administrator?.id as number | undefined) ?? null;
  }
}

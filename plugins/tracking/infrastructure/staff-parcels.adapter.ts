import { ParcelRepository } from '@cod/plugin-carriers';
import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import type { ParcelEventOutcome, TrackingStatus } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { ApplyParcelEventService } from '../application/apply-parcel-event.service';
import { CloseDeliveredOrderService } from '../application/close-delivered-order.service';
import type { StaffParcels } from '../domain/ports/tracking-reads.port';

/** {@link StaffParcels} over the one event path. */
@Injectable()
export class StaffParcelsAdapter implements StaffParcels<RequestContext> {
  constructor(
    private readonly parcels: ParcelRepository,
    private readonly events: ApplyParcelEventService,
    private readonly administrators: AdministratorService,
    private readonly closing: CloseDeliveredOrderService,
  ) {}

  async closeOrder(ctx: RequestContext, codOrderId: string): Promise<void> {
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    await this.closing.close(scope, codOrderId, await this.actorOf(ctx));
  }

  async set(ctx: RequestContext, codOrderId: string, status: TrackingStatus): Promise<ParcelEventOutcome> {
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    const found = await this.parcels.ofOrders(scope, [codOrderId]);
    const live = found.find((parcel) => parcel.state === 'dispatched');
    if (live === undefined) return 'inactive';
    const parcel = await this.parcels.find(scope, live.id);
    // Keyed on the stage it moves from, so the same request twice at once is one event.
    const key = `staff:${status}:${String(parcel?.lastEventAt?.getTime() ?? 0)}`;
    return this.events.apply(scope, {
      parcelId: live.id,
      status,
      rawStatus: null,
      occurredAt: new Date(),
      source: 'staff',
      eventKey: key,
      actorId: await this.actorOf(ctx),
    });
  }

  /** The order's history names the administrator, as every staff move does. */
  private async actorOf(ctx: RequestContext): Promise<number | null> {
    const administrator = await this.administrators.findOneByUserId(ctx, ctx.activeUserId ?? '');
    return (administrator?.id as number | undefined) ?? null;
  }
}

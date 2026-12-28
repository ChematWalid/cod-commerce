import { ParcelRepository } from '@cod/plugin-carriers';
import { RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import type { CarrierTrackingStatus, ParcelEventOutcome, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, type RequestContext } from '@vendure/core';
import { ApplyParcelEventService } from '../application/apply-parcel-event.service';
import { CloseDeliveredOrderService } from '../application/close-delivered-order.service';
import type { ParcelLoss } from '../domain/loss';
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

  async set(ctx: RequestContext, codOrderId: string, status: CarrierTrackingStatus): Promise<ParcelEventOutcome> {
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    const live = await this.liveOf(scope, codOrderId);
    if (live === undefined) return 'inactive';
    // Keyed on the stage it moves from, so the same request twice at once is one event.
    const key = `staff:${status}:${String(live.lastEventAt?.getTime() ?? 0)}`;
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

  async markLost(ctx: RequestContext, codOrderId: string, loss: ParcelLoss): Promise<ParcelEventOutcome> {
    const scope = new RequestTenantScope(ctx, tenantOf(ctx).businessId);
    const live = await this.liveOf(scope, codOrderId);
    if (live === undefined) return 'inactive';
    return this.events.markLost(scope, { ...loss, parcelId: live.id, actorId: await this.actorOf(ctx) });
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

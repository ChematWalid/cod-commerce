import { EveryStorePermissions } from '@cod/plugin-tenancy';
import {
  orderListQuerySchema,
  PAYOUT_PERMISSION,
  TRACKING_ERROR_CODES,
  trackingListQuerySchema,
  type OrderListQuery,
  type TrackingListQuery,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { TrackingRefusalError } from '../domain/errors';

@Injectable()
export class TrackingQueries {
  constructor(private readonly permissions: EveryStorePermissions) {}

  /**
   * The page's query read twice: the order filters as `GET /orders` reads them, then tracking's own.
   *
   * @throws {TrackingRefusalError} `invalid-input`; zod's issues are dropped, since a search may hold a phone or a name.
   */
  async read(ctx: RequestContext, query: unknown): Promise<{ orders: OrderListQuery; tracking: TrackingListQuery }> {
    const orders = orderListQuerySchema.safeParse(query ?? {});
    const tracking = trackingListQuerySchema.safeParse(query ?? {});
    if (!orders.success || !tracking.success) throw new TrackingRefusalError(TRACKING_ERROR_CODES.INVALID_INPUT);
    if (tracking.data.payout !== undefined) await this.assertSeesPayout(ctx);
    return { orders: orders.data, tracking: tracking.data };
  }

  private async assertSeesPayout(ctx: RequestContext): Promise<void> {
    const held = await this.permissions.heldOf(ctx, [PAYOUT_PERMISSION]);
    if (!held.has(PAYOUT_PERMISSION)) throw new ForbiddenError();
  }
}

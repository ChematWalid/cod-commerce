import { RateLimitedError, RateLimiter } from '@cod/plugin-rate-limit';
import { EveryStorePermissions, tenantOf } from '@cod/plugin-tenancy';
import {
  orderExportBodySchema,
  type OrderExportView,
  type OrderListQuery,
  PAYOUT_PERMISSION,
  type PermissionKey,
  type TrackingListQuery,
  trackingExportBodySchema,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ACTION_REACH, type ActionReachPort } from '../application/action-caller';
import type { ExportContext } from '../application/export-context';
import { type OrderExportRequest, ExportOrdersService } from '../application/export-orders.service';
import { OrderExportStatusService } from '../application/order-export-status.service';
import { ORDER_OPS_ERROR_CODES as C } from '../domain/constants';
import { OrderListRefusedError } from '../domain/errors';
import { exportColumnsOf, type PlaceNameScript } from '../domain/order-export';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';
import { parseInput } from './request-body';

/** The language i18next picked for the request: Arabic headers come with Arabic place names. */
const ARABIC = 'ar';
/** The business's hourly budget of exports: each counts up to 20 001 orders and writes a file or queues a job. */
const EXPORT_POLICY = 'order-export-business';
/** What a deliveries export needs on the whole store, beside the orders' own reach (D5205). */
const DELIVERIES: PermissionKey = 'tracking.view-all';

/** A deliveries export as tracking asks it: its body, the list query already read into orders and tracking filters. */
export interface DeliveryExportAsk extends Omit<ReturnType<typeof trackingExportBodySchema.parse>, 'query'> {
  readonly query: OrderListQuery;
  readonly tracking: TrackingListQuery;
}

const contextOf = (ctx: RequestContext): ExportContext<RequestContext> => ({
  request: ctx,
  businessId: tenantOf(ctx).businessId,
});

const scriptOf = (ctx: RequestContext): PlaceNameScript =>
  (ctx.req as { language?: unknown } | undefined)?.language === ARABIC ? 'ar' : 'fr';

/**
 * One path per export handler for both API surfaces. `orders.view` is the guard's; the exported store must then be one
 * where the caller sees every order, `orders.view-all` (D4203, D4209), else it is refused as the list refuses a store,
 * and an export is read back only on such a store.
 */
@Injectable()
export class OrderExports {
  // eslint-disable-next-line max-params -- wiring: one argument per dependency of the handlers
  constructor(
    private readonly exports: ExportOrdersService<ExportContext<RequestContext>>,
    private readonly statuses: OrderExportStatusService<ExportContext<RequestContext>>,
    @Inject(ACTION_REACH) private readonly reach: ActionReachPort<RequestContext>,
    private readonly limiter: RateLimiter,
    private readonly everyStore: EveryStorePermissions,
  ) {}

  /**
   * Starts an export of `body` (`orderExportBodySchema`).
   * @throws {@link InvalidInputError} for a body breaking the schema
   * @throws {@link OrderListRefusedError} for a store without `orders.view-all` in reach
   * @throws RateLimitedError (429) past the business's export budget, before anything is counted
   */
  async start(ctx: RequestContext, body: unknown): Promise<OrderExportView> {
    const { query, ...order } = parseInput(orderExportBodySchema, body ?? {});
    return this.startIn(ctx, { ...order, query: query ?? {} }, P.viewAll);
  }

  /**
   * The deliveries export (D5205) on the same job; the caller parsed the body.
   * @throws as {@link start}, the store needing `tracking.view-all` as well
   */
  startDeliveries(ctx: RequestContext, order: DeliveryExportAsk): Promise<OrderExportView> {
    return this.startIn(ctx, order, DELIVERIES);
  }

  private async startIn(
    ctx: RequestContext,
    order: Omit<OrderExportRequest, 'columns' | 'script' | 'label'>,
    permission: PermissionKey,
  ): Promise<OrderExportView> {
    const stores = await this.wholeStoresOf(ctx, permission);
    if (!stores.includes(order.storeId)) throw new OrderListRefusedError(C.LIST_STORE_REFUSED);
    const spent = await this.limiter.consume(EXPORT_POLICY, tenantOf(ctx).businessId);
    if (!spent.allowed) throw new RateLimitedError(spent.retryAfterSeconds);
    return this.exports.export(contextOf(ctx), {
      ...order,
      columns: exportColumnsOf(order.template, await this.seesPayout(ctx)),
      script: scriptOf(ctx),
      label: (headerId) => ctx.translate(headerId),
    });
  }

  /**
   * The export `id`, if it is one of a store where the caller sees every order (and, for a deliveries export, every
   * parcel), with a fresh download link once done.
   * @throws {@link OrderExportNotFoundError} for any other id, another business's included (ADR 0002)
   */
  async status(ctx: RequestContext, id: unknown): Promise<OrderExportView> {
    const [orders, deliveries] = [await this.wholeStoresOf(ctx, P.viewAll), await this.wholeStoresOf(ctx, DELIVERIES)];
    const exportId = typeof id === 'string' ? id : '';
    return this.statuses.status(contextOf(ctx), exportId, {
      storeIds: orders,
      deliveryStoreIds: deliveries.filter((store) => orders.includes(store)),
      seesPayout: await this.seesPayout(ctx),
    });
  }

  private async seesPayout(ctx: RequestContext): Promise<boolean> {
    return (await this.everyStore.heldOf(ctx, [PAYOUT_PERMISSION])).has(PAYOUT_PERMISSION);
  }

  /** The stores where the caller holds `permission` and sees every order (`orders.view` and `orders.view-all`). */
  private async wholeStoresOf(ctx: RequestContext, permission: PermissionKey): Promise<readonly string[]> {
    const reach = await this.reach.reachOf(ctx, permission);
    return reach?.storeIds.filter((id) => !reach.assigned?.storeIds.includes(id)) ?? [];
  }
}

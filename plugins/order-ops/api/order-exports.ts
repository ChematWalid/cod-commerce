import { RateLimitedError, RateLimiter } from '@cod/plugin-rate-limit';
import { tenantOf } from '@cod/plugin-tenancy';
import { orderExportBodySchema, type OrderExportView } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ACTION_REACH, type ActionReachPort } from '../application/action-caller';
import type { ExportContext } from '../application/export-context';
import { ExportOrdersService } from '../application/export-orders.service';
import { OrderExportStatusService } from '../application/order-export-status.service';
import { ORDER_OPS_ERROR_CODES as C } from '../domain/constants';
import { OrderListRefusedError } from '../domain/errors';
import type { PlaceNameScript } from '../domain/order-export';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';
import { parseInput } from './request-body';

/** The language i18next picked for the request: Arabic headers come with Arabic place names. */
const ARABIC = 'ar';
/** The business's hourly budget of exports: each counts up to 20 001 orders and writes a file or queues a job. */
const EXPORT_POLICY = 'order-export-business';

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
  constructor(
    private readonly exports: ExportOrdersService<ExportContext<RequestContext>>,
    private readonly statuses: OrderExportStatusService<ExportContext<RequestContext>>,
    @Inject(ACTION_REACH) private readonly reach: ActionReachPort<RequestContext>,
    private readonly limiter: RateLimiter,
  ) {}

  /**
   * Starts an export of `body` (`orderExportBodySchema`).
   * @throws {@link InvalidInputError} for a body breaking the schema
   * @throws {@link OrderListRefusedError} for a store without `orders.view-all` in reach
   * @throws RateLimitedError (429) past the business's export budget, before anything is counted
   */
  async start(ctx: RequestContext, body: unknown): Promise<OrderExportView> {
    const { query, ...order } = parseInput(orderExportBodySchema, body ?? {});
    if (!(await this.wholeStoresOf(ctx)).includes(order.storeId)) throw new OrderListRefusedError(C.LIST_STORE_REFUSED);
    const spent = await this.limiter.consume(EXPORT_POLICY, tenantOf(ctx).businessId);
    if (!spent.allowed) throw new RateLimitedError(spent.retryAfterSeconds);
    return this.exports.export(contextOf(ctx), {
      ...order,
      query: query ?? {},
      script: scriptOf(ctx),
      label: (headerId) => ctx.translate(headerId),
    });
  }

  /**
   * The export `id`, if it is one of a store where the caller sees every order, with a fresh download link once done.
   * @throws {@link OrderExportNotFoundError} for any other id, another business's included (ADR 0002)
   */
  async status(ctx: RequestContext, id: unknown): Promise<OrderExportView> {
    return this.statuses.status(contextOf(ctx), await this.wholeStoresOf(ctx), typeof id === 'string' ? id : '');
  }

  /** The stores where the caller holds `orders.view-all` (and `orders.view`), so every order is in reach. */
  private async wholeStoresOf(ctx: RequestContext): Promise<readonly string[]> {
    const reach = await this.reach.reachOf(ctx, P.viewAll);
    return reach?.storeIds.filter((id) => !reach.assigned?.storeIds.includes(id)) ?? [];
  }
}

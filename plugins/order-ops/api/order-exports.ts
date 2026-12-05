import { tenantOf } from '@cod/plugin-tenancy';
import { orderExportBodySchema, type OrderExportView } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { ACTION_REACH, type ActionReachPort } from '../application/action-caller';
import type { ExportContext } from '../application/export-context';
import { ExportOrdersService } from '../application/export-orders.service';
import { ORDER_OPS_ERROR_CODES as C } from '../domain/constants';
import { OrderListRefusedError } from '../domain/errors';
import type { PlaceNameScript } from '../domain/order-export';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';
import { parseInput } from './request-body';

/** The language i18next picked for the request: Arabic headers come with Arabic place names. */
const ARABIC = 'ar';

const scriptOf = (ctx: RequestContext): PlaceNameScript =>
  (ctx.req as { language?: unknown } | undefined)?.language === ARABIC ? 'ar' : 'fr';

/**
 * One path per export handler for both API surfaces. `orders.view` is the guard's; the exported store must then be one
 * where the caller sees every order, `orders.view-all` (D4203, D4209), else it is refused as the list refuses a store.
 */
@Injectable()
export class OrderExports {
  constructor(
    private readonly exports: ExportOrdersService<ExportContext<RequestContext>>,
    @Inject(ACTION_REACH) private readonly reach: ActionReachPort<RequestContext>,
  ) {}

  /**
   * Starts an export of `body` (`orderExportBodySchema`).
   * @throws {@link InvalidInputError} for a body breaking the schema
   * @throws {@link OrderListRefusedError} for a store without `orders.view-all` in reach
   */
  async start(ctx: RequestContext, body: unknown): Promise<OrderExportView> {
    const { query, ...order } = parseInput(orderExportBodySchema, body ?? {});
    await this.checkWholeStore(ctx, order.storeId);
    return this.exports.export({ request: ctx, businessId: tenantOf(ctx).businessId }, {
      ...order,
      query: query ?? {},
      script: scriptOf(ctx),
      label: (headerId) => ctx.translate(headerId),
    });
  }

  private async checkWholeStore(ctx: RequestContext, storeId: string): Promise<void> {
    const reach = await this.reach.reachOf(ctx, P.viewAll);
    const whole = reach?.storeIds.filter((id) => !reach.assigned?.storeIds.includes(id)) ?? [];
    if (!whole.includes(storeId)) throw new OrderListRefusedError(C.LIST_STORE_REFUSED);
  }
}

import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderDetail } from '@cod/shared';
import { Controller, Get, Param, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OrderOpsRestErrorFilter } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { OrderDetails } from './order-details';

/** The order detail over REST (D4308). `:id` is the public `cod_order` id (ADR 0003). */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class OrderDetailController {
  constructor(private readonly details: OrderDetails) {}

  /**
   * The order page's shell: header, lines, money, discounts, buyer, custom fields, the actions the caller may take and
   * the capabilities. An order outside the stores where the caller holds `orders.view` is 404, another business's alike.
   */
  @Get(':id/detail')
  @requirePermission(P.view)
  detail(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OrderDetail> {
    return this.details.detailOf(ctx, id);
  }
}

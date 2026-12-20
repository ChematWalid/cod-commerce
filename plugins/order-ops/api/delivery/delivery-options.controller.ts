import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderShippingQuote, Town } from '@cod/shared';
import { Controller, Get, Param, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OrderOpsRestErrorFilter } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { DeliveryOptions } from './delivery-options';

/** The order form's delivery options over REST (P4.S3 Task 6); both read only. */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class DeliveryOptionsController {
  constructor(private readonly options: DeliveryOptions) {}

  /** The stop-desk communes of `?provinceCode` the active store offers (orders.view). */
  @Get('stopdesk-options')
  @requirePermission(P.view)
  stopdesks(@Ctx() ctx: RequestContext, @Query() query: unknown): Promise<readonly Town[]> {
    return this.options.stopdesks(ctx, query);
  }

  /** `{price, source, resolved}` of the order's parcel to `?provinceCode&townOns&stopdesk` (orders.edit). */
  @Get(':id/shipping-quote')
  @requirePermission(P.edit)
  shippingQuote(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Query() query: unknown,
  ): Promise<OrderShippingQuote> {
    return this.options.shippingQuote(ctx, id, query);
  }
}

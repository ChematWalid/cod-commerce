import { RateLimit } from '@cod/plugin-rate-limit';
import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import type { OfferOptions, OrderEditPreview } from '@cod/shared';
import { Body, Controller, Get, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OrderOpsRestErrorFilter } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { UpsellOptions } from './upsell-options';

/**
 * The agent upsell over REST (D4304): both read only (`orders.view` on the order's store, else 404), and both
 * priced by the engine, so limited per client address (`order-reprice-ip`, 429 past it). Switching to an
 * option is `POST /orders/:id/edit` (orders.edit) with the option's cart and its `total` as `expectedTotal`.
 */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class UpsellController {
  constructor(private readonly upsell: UpsellOptions) {}

  /** `OfferOptions`: the order now and its quantity tiers and free-delivery threshold above it, priced by the engine. */
  @Get(':id/offer-options')
  @requirePermission(P.view)
  @RateLimit('order-reprice-ip')
  offerOptions(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OfferOptions> {
    return this.upsell.offerOptions(ctx, id);
  }

  /** The `OrderEditPreview` of `{cart}` with the order's own buyer and delivery; writes nothing. */
  @Post(':id/reprice-preview')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.view)
  @RateLimit('order-reprice-ip')
  repricePreview(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body() body: unknown,
  ): Promise<OrderEditPreview> {
    return this.upsell.repricePreview(ctx, id, body);
  }
}

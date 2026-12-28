import { RateLimit } from '@cod/plugin-rate-limit';
import { requireAnyPermission, RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderContactEdit, OrderEditPreview } from '@cod/shared';
import { Body, Controller, HttpCode, HttpStatus, Param, Patch, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import { OrderOpsRestErrorFilter } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { OrderEdits } from './order-edits';

/**
 * Editing a placed order over REST (ADR 0017, D4301): the cart, buyer and delivery the agent wants and the total they
 * saw. `:id` is the public `cod_order` id (ADR 0003); an order outside the stores where the caller holds `orders.edit`
 * or `orders.items.edit` is 404; products need the second and all else the first (403, D6726), and a typed shipping
 * price also needs `orders.discount` (403).
 */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class OrderEditController {
  constructor(private readonly edits: OrderEdits) {}

  /** `OrderEditPreview` of the edit at today's prices; writes nothing. Rate limited per client address (429). */
  @Post(':id/edit-preview')
  @HttpCode(HttpStatus.OK)
  @requireAnyPermission(P.edit, P.itemsEdit)
  @RateLimit('order-reprice-ip')
  preview(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<OrderEditPreview> {
    return this.edits.preview(ctx, id, body);
  }

  /**
   * Applies the edit at the engine's price and answers what it did. 409 `order-total-changed` with the fresh `preview`
   * when the total differs from `expectedTotal` (nothing written), 409 when the order is past editing, 422 when a
   * product is unavailable or short.
   */
  @Post(':id/edit')
  @HttpCode(HttpStatus.OK)
  @requireAnyPermission(P.edit, P.itemsEdit)
  edit(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<OrderEditPreview> {
    return this.edits.edit(ctx, id, body);
  }

  /**
   * Changes the buyer's name, phone and address (`OrderContactInput`), until delivery (D4305): the cart, delivery and
   * note stay. A new phone of a pending order may re-price it: 409 `order-total-changed` unless `expectedTotal` holds.
   */
  @Patch(':id/contact')
  @requirePermission(P.edit)
  contact(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<OrderContactEdit> {
    return this.edits.contact(ctx, id, body);
  }
}

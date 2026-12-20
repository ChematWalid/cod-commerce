import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderTotals } from '@cod/shared';
import { Body, Controller, Delete, HttpCode, HttpStatus, Param, Post, Query, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import type { ManualDiscountAdded } from '../../application/discounts/manual-discount.service';
import { OrderOpsRestErrorFilter } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { OrderDiscounts } from './order-discounts';

/**
 * An order's manual discounts over REST (D4303): `:id` is the public `cod_order` id (ADR 0003); an order outside the
 * stores where the caller holds `orders.discount` is 404. Only before dispatch (409 `order-not-editable`).
 */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class OrderDiscountsController {
  constructor(private readonly discounts: OrderDiscounts) {}

  /**
   * Adds `{amount, note, expectedTotal}` (whole DZD) and answers the row and the totals; 422 when it would pass the
   * goods, 409 `order-total-changed` (with the stored totals) when the order's total is no longer `expectedTotal`.
   */
  @Post(':id/discounts')
  @HttpCode(HttpStatus.CREATED)
  @requirePermission(P.discount)
  add(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<ManualDiscountAdded> {
    return this.discounts.add(ctx, id, body);
  }

  /**
   * Removes the order's discount `discountId` when its total is still `?expectedTotal=` and answers the totals; 404 for
   * one the order does not hold, 409 `order-total-changed` for a stale total.
   */
  @Delete(':id/discounts/:discountId')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.discount)
  remove(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Param('discountId') discountId: string,
    @Query() query: unknown,
  ): Promise<OrderTotals> {
    return this.discounts.remove(ctx, id, discountId, query);
  }
}

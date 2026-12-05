import { requirePermission } from '@cod/plugin-rbac/guard';
import { IDEMPOTENCY_KEY_HEADER } from '@cod/shared';
import { Body, Controller, Get, Headers, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import type { DuplicatedOrder, DuplicatePrefill } from '../application/duplicate-order.service';
import type { PreConfirmView } from '../application/pre-confirm.service';
import { OrderOpsRestErrorFilter } from './error-mapping';
import { OrderDuplicates } from './order-duplicates';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/**
 * Duplicating an order and looking ahead at its confirm, over REST (ADR 0017), staff only. `:id` is the public
 * `cod_order` id (ADR 0003); an order outside the stores where the caller holds the handler's permission is 404.
 */
@Controller('orders')
@UseFilters(OrderOpsRestErrorFilter)
export class OrderDuplicatesController {
  constructor(private readonly duplicates: OrderDuplicates) {}

  /** The order's buyer and cart, `original.total` as placed and `calculated` at today's prices; writes nothing. */
  @Get(':id/duplicate-prefill')
  @requirePermission(P.create)
  prefill(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<DuplicatePrefill> {
    return this.duplicates.prefill(ctx, id);
  }

  /**
   * Places `{orderClient, orderItems}` as a new pending order in the source order's store at the calculated total
   * (D4110); 201 with its public id and number. The `Idempotency-Key` header (a uuid, 400 without) places it once: a
   * retry answers the same order, 422 when the key came with another body or order (D4300). 422 when a line is short
   * or the delivery unpriced, 409 when the buyer's history changed meanwhile.
   */
  @Post(':id/duplicate')
  @requirePermission(P.create)
  duplicate(
    @Ctx() ctx: RequestContext,
    @Param('id') id: string,
    @Body() body: unknown,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
  ): Promise<DuplicatedOrder> {
    return this.duplicates.duplicate(ctx, id, body, key);
  }

  /** `{warnings, blocked?}`: what a confirm would meet now (D4105); the order does not move. */
  @Get(':id/pre-confirm')
  @requirePermission(P.confirm)
  preConfirm(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<PreConfirmView> {
    return this.duplicates.preConfirm(ctx, id);
  }
}

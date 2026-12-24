import { RateLimit } from '@cod/plugin-rate-limit';
import { RequireJson, requirePermission } from '@cod/plugin-rbac/guard';
import { IDEMPOTENCY_KEY_HEADER } from '@cod/shared';
import { Body, Controller, Get, Headers, HttpCode, HttpStatus, Param, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import type { DuplicatedOrder, DuplicatePrefill } from '../application/duplicate-order.service';
import type { NewOrder } from '../application/idempotent-placement';
import type { PreConfirmView } from '../application/pre-confirm.service';
import type { OrderTotals } from '../domain/ports/duplicate-order.port';
import { OrderOpsRestErrorFilter } from './error-mapping';
import { OrderDuplicates } from './order-duplicates';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/**
 * Creating and duplicating an order and looking ahead at its confirm, over REST (ADR 0017), staff only. `:id` is the public
 * `cod_order` id (ADR 0003); an order outside the stores where the caller holds the handler's permission is 404.
 */
@Controller('orders')
@RequireJson()
@UseFilters(OrderOpsRestErrorFilter)
export class OrderDuplicatesController {
  constructor(private readonly duplicates: OrderDuplicates) {}

  /**
   * `{storeId, orderClient, orderItems}` priced as a create would place it: the create form's live total; writes
   * nothing. `storeId` must be the active store, holding `orders.create` (else 403).
   */
  @Post('quote')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.create)
  @RateLimit('order-reprice-ip')
  quote(@Ctx() ctx: RequestContext, @Body() body: unknown): Promise<OrderTotals> {
    return this.duplicates.quote(ctx, body);
  }

  /**
   * Places `{storeId, orderClient, orderItems, expectedTotal}` as a new pending, unassigned order in the active store
   * at the calculated total (D4110); 201 with its public id and number. 403 for another store than the active one, 409
   * `order-total-changed` when it was placed at another total than `expectedTotal`, nothing written: the client
   * re-calls `/orders/quote` (D4301); the `Idempotency-Key` header as for a duplicate (D4300); no spam gate (staff placed it).
   */
  @Post()
  @requirePermission(P.create)
  create(
    @Ctx() ctx: RequestContext,
    @Body() body: unknown,
    @Headers(IDEMPOTENCY_KEY_HEADER) key: unknown,
  ): Promise<NewOrder> {
    return this.duplicates.create(ctx, body, key);
  }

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

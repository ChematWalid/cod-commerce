import { requirePermission } from '@cod/plugin-rbac/guard';
import { Body, Controller, HttpCode, HttpStatus, Param, Patch, Post, UseFilters } from '@nestjs/common';
import { Ctx, type RequestContext } from '@vendure/core';
import type { OrderActionResult } from '../application/order-actions.service';
import { OrderOpsRestErrorFilter } from './error-mapping';
import { OrderActions } from './order-actions';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/**
 * The merchant order actions for clients that do not speak GraphQL (ADR 0017). `:id` is the public `cod_order` id
 * (ADR 0003); an order outside the stores where the caller holds the action's permission is 404, another business's
 * alike. Each answers the order as it now stands.
 */
@Controller('orders')
@UseFilters(OrderOpsRestErrorFilter)
export class OrderActionsController {
  constructor(private readonly actions: OrderActions) {}

  /** Confirms; a second confirm answers the same order. 422 `order-ops.confirm-blocked` when a check refuses. */
  @Post('confirm/:id')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.confirm)
  confirm(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OrderActionResult> {
    return this.actions.confirm(ctx, id);
  }

  /** Cancels with `{cancelReasonId?, note?}` as the business's cancel policy requires (422 otherwise). */
  @Post('cancel/:id')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.cancel)
  cancel(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<OrderActionResult> {
    return this.actions.cancel(ctx, id, body);
  }

  /** Schedules a callback at `{scheduleDate}`, a future ISO instant. */
  @Post('schedule/:id')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.schedule)
  schedule(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<OrderActionResult> {
    return this.actions.schedule(ctx, id, body);
  }

  /**
   * `{status}`: `pending` restores (orders.cancel), `confirmed` confirms (orders.confirm), `canceled` cancels
   * (orders.cancel), any other text sets the custom order status of that name (orders.edit); 422 for none. The guard
   * asks `orders.view`; the routed action's own permission is then checked on the order's store (403 when held on no
   * store).
   */
  @Patch(':id')
  @requirePermission(P.view)
  setStatus(@Ctx() ctx: RequestContext, @Param('id') id: string, @Body() body: unknown): Promise<OrderActionResult> {
    return this.actions.setStatus(ctx, id, body);
  }

  /** Announces the order's device as trusted (`device.trusted`); 422 for an order placed without one. */
  @Post(':id/trust-device')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.edit)
  trustDevice(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OrderActionResult> {
    return this.actions.trustDevice(ctx, id);
  }

  /** Flags a pending order as spam (D4114); 422 for any other state. */
  @Post(':id/mark-spam')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.edit)
  markSpam(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OrderActionResult> {
    return this.actions.markSpam(ctx, id);
  }

  @Post(':id/unmark-spam')
  @HttpCode(HttpStatus.OK)
  @requirePermission(P.unmarkSpam)
  unmarkSpam(@Ctx() ctx: RequestContext, @Param('id') id: string): Promise<OrderActionResult> {
    return this.actions.unmarkSpam(ctx, id);
  }
}

import { requirePermission } from '@cod/plugin-rbac/guard';
import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import type { OrderActionResult } from '../application/order-actions.service';
import { withOrderOpsErrors } from './error-mapping';
import { OrderActions } from './order-actions';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/** The merchant order actions on the Admin API, for the dashboard; the same actions as the REST routes. */
@Resolver()
export class OrderActionsResolver {
  constructor(private readonly actions: OrderActions) {}

  /** Confirms an order (orders.confirm); a second confirm answers the same order. */
  @Mutation()
  @requirePermission(P.confirm)
  confirmCodOrder(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<OrderActionResult> {
    return withOrderOpsErrors(() => this.actions.confirm(ctx, id));
  }

  /** Cancels an order as the cancel policy requires (orders.cancel). */
  @Mutation()
  @requirePermission(P.cancel)
  cancelCodOrder(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('input') input: unknown,
  ): Promise<OrderActionResult> {
    return withOrderOpsErrors(() => this.actions.cancel(ctx, id, input));
  }

  /** Sets an API status or a custom order status by name (orders.view, then the routed action's permission). */
  @Mutation()
  @requirePermission(P.view)
  setCodOrderStatus(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('status') status: unknown,
  ): Promise<OrderActionResult> {
    return withOrderOpsErrors(() => this.actions.setStatus(ctx, id, { status }));
  }

  /** Schedules a callback (orders.schedule). */
  @Mutation()
  @requirePermission(P.schedule)
  scheduleCodOrder(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('scheduleDate') scheduleDate: unknown,
  ): Promise<OrderActionResult> {
    return withOrderOpsErrors(() => this.actions.schedule(ctx, id, { scheduleDate }));
  }

  /** Announces the order's device as trusted (orders.edit). */
  @Mutation()
  @requirePermission(P.edit)
  trustCodOrderDevice(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<OrderActionResult> {
    return withOrderOpsErrors(() => this.actions.trustDevice(ctx, id));
  }

  /** Flags a pending order as spam (orders.edit). */
  @Mutation()
  @requirePermission(P.edit)
  markCodOrderSpam(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<OrderActionResult> {
    return withOrderOpsErrors(() => this.actions.markSpam(ctx, id));
  }

  @Mutation()
  @requirePermission(P.unmarkSpam)
  unmarkCodOrderSpam(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<OrderActionResult> {
    return withOrderOpsErrors(() => this.actions.unmarkSpam(ctx, id));
  }
}

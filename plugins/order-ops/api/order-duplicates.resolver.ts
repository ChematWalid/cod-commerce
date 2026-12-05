import { requirePermission } from '@cod/plugin-rbac/guard';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import type { DuplicatedOrder, DuplicatePrefill } from '../application/duplicate-order.service';
import type { PreConfirmView } from '../application/pre-confirm.service';
import { withOrderOpsErrors } from './error-mapping';
import { OrderDuplicates } from './order-duplicates';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/** Duplicating an order and looking ahead at its confirm on the Admin API; the same handlers as the REST routes. */
@Resolver()
export class OrderDuplicatesResolver {
  constructor(private readonly duplicates: OrderDuplicates) {}

  /** The duplicate form's prefill (orders.create); writes nothing. */
  @Query()
  @requirePermission(P.create)
  codOrderDuplicatePrefill(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<DuplicatePrefill> {
    return withOrderOpsErrors(() => this.duplicates.prefill(ctx, id));
  }

  /** Places a copy of an order at the calculated total, once per `idempotencyKey` (orders.create, D4300). */
  @Mutation()
  @requirePermission(P.create)
  duplicateCodOrder(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('input') input: unknown,
    @Args('idempotencyKey') idempotencyKey: unknown,
  ): Promise<DuplicatedOrder> {
    return withOrderOpsErrors(() => this.duplicates.duplicate(ctx, id, input, idempotencyKey));
  }

  /** What a confirm would meet now (orders.confirm); the order does not move. */
  @Query()
  @requirePermission(P.confirm)
  codOrderPreConfirm(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<PreConfirmView> {
    return withOrderOpsErrors(() => this.duplicates.preConfirm(ctx, id));
  }
}

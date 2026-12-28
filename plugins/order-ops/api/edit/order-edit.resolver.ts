import { RateLimit } from '@cod/plugin-rate-limit';
import { requireAnyPermission, requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderContactEdit, OrderEditPreview } from '@cod/shared';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import { withOrderOpsErrors } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { OrderEdits } from './order-edits';

/** Editing a placed order on the Admin API; the same handlers as the REST routes. */
@Resolver()
export class OrderEditResolver {
  constructor(private readonly edits: OrderEdits) {}

  @Query()
  @requireAnyPermission(P.edit, P.itemsEdit)
  @RateLimit('order-reprice-ip')
  codOrderEditPreview(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('input') input: unknown,
  ): Promise<OrderEditPreview> {
    return withOrderOpsErrors(() => this.edits.preview(ctx, id, input));
  }

  @Mutation()
  @requireAnyPermission(P.edit, P.itemsEdit)
  editCodOrder(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('input') input: unknown,
  ): Promise<OrderEditPreview> {
    return withOrderOpsErrors(() => this.edits.edit(ctx, id, input));
  }

  /** Changes the buyer's name, phone and address until delivery (orders.edit). */
  @Mutation()
  @requirePermission(P.edit)
  editCodOrderContact(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('input') input: unknown,
  ): Promise<OrderContactEdit> {
    return withOrderOpsErrors(() => this.edits.contact(ctx, id, input));
  }
}

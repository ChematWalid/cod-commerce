import { requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderExportView } from '@cod/shared';
import { Args, Mutation, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import { withOrderOpsErrors } from './error-mapping';
import { OrderExports } from './order-exports';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/** The orders export on the Admin API; the same handler as `POST /orders/export`. */
@Resolver()
export class OrderExportResolver {
  constructor(private readonly exports: OrderExports) {}

  /** Exports one store's orders (orders.view, then orders.view-all on that store). */
  @Mutation()
  @requirePermission(P.view)
  startCodOrderExport(@Ctx() ctx: RequestContext, @Args('input') input: unknown): Promise<OrderExportView> {
    return withOrderOpsErrors(() => this.exports.start(ctx, input));
  }

  /** An export, polled until it is done (orders.view, then orders.view-all on its store). */
  @Query()
  @requirePermission(P.view)
  codOrderExport(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<OrderExportView> {
    return withOrderOpsErrors(() => this.exports.status(ctx, id));
  }
}

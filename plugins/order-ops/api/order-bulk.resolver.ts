import { requirePermission } from '@cod/plugin-rbac/guard';
import type { BulkStatusResult } from '@cod/shared';
import { Args, Mutation, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import { withOrderOpsErrors } from './error-mapping';
import { OrderBulkActions } from './order-bulk-actions';
import { ORDER_OPS_PERMISSIONS as P } from './permissions';

/** The bulk order actions on the Admin API; the same handler as `POST /orders/bulk`. */
@Resolver()
export class OrderBulkResolver {
  constructor(private readonly bulk: OrderBulkActions) {}

  /** Sets one status on many orders, order by order (orders.view, then each order's routed permission). */
  @Mutation()
  @requirePermission(P.view)
  bulkSetCodOrderStatus(@Ctx() ctx: RequestContext, @Args('input') input: unknown): Promise<BulkStatusResult[]> {
    return withOrderOpsErrors(() => this.bulk.setStatus(ctx, input));
  }
}

import { requirePermission } from '@cod/plugin-rbac/guard';
import type { ClientHistory } from '@cod/shared';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import { withOrderOpsErrors } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { ClientHistories } from './client-histories';

/** A buyer's history on the Admin API; the same handler as the REST route. */
@Resolver()
export class ClientHistoryResolver {
  constructor(private readonly histories: ClientHistories) {}

  /** The history of the order's buyer by its own phone (orders.view); a `phone` must be the order's. */
  @Query()
  @requirePermission(P.view)
  codOrderClientHistory(
    @Ctx() ctx: RequestContext,
    @Args('orderId') orderId: unknown,
    @Args('phone') phone: unknown,
  ): Promise<ClientHistory> {
    return withOrderOpsErrors(() => this.histories.historyOf(ctx, { orderId, phone }));
  }
}

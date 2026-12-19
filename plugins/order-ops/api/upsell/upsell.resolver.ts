import { RateLimit } from '@cod/plugin-rate-limit';
import { requirePermission } from '@cod/plugin-rbac/guard';
import type { OfferOptions, OrderEditPreview } from '@cod/shared';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import { withOrderOpsErrors } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { UpsellOptions } from './upsell-options';

/** The agent upsell on the Admin API; the same handlers as the REST routes. */
@Resolver()
export class UpsellResolver {
  constructor(private readonly upsell: UpsellOptions) {}

  /** The order now and its priced upsell options (orders.view). */
  @Query()
  @requirePermission(P.view)
  @RateLimit('order-reprice-ip')
  codOrderOfferOptions(@Ctx() ctx: RequestContext, @Args('id') id: unknown): Promise<OfferOptions> {
    return withOrderOpsErrors(() => this.upsell.offerOptions(ctx, id));
  }

  /** The edit preview of any cart with the order's own buyer (orders.view); writes nothing. */
  @Query()
  @requirePermission(P.view)
  @RateLimit('order-reprice-ip')
  codOrderRepricePreview(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('cart') cart: unknown,
  ): Promise<OrderEditPreview> {
    return withOrderOpsErrors(() => this.upsell.repricePreview(ctx, id, { cart }));
  }
}

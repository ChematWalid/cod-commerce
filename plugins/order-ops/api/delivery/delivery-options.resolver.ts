import { requirePermission } from '@cod/plugin-rbac/guard';
import type { OrderShippingQuote, Town } from '@cod/shared';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import { withOrderOpsErrors } from '../error-mapping';
import { ORDER_OPS_PERMISSIONS as P } from '../permissions';
import { DeliveryOptions } from './delivery-options';

/** The order form's delivery options on the Admin API; the same handlers as the REST routes. */
@Resolver()
export class DeliveryOptionsResolver {
  constructor(private readonly options: DeliveryOptions) {}

  /** The delivery price of the order's parcel to a place (orders.edit); never waived. */
  @Query()
  @requirePermission(P.edit)
  codOrderShippingQuote(
    @Ctx() ctx: RequestContext,
    @Args('id') id: unknown,
    @Args('input') input: unknown,
  ): Promise<OrderShippingQuote> {
    return withOrderOpsErrors(() => this.options.shippingQuote(ctx, id, input));
  }

  /** The stop-desk communes of a wilaya the active store offers (orders.view). */
  @Query()
  @requirePermission(P.view)
  codOrderStopdeskOptions(
    @Ctx() ctx: RequestContext,
    @Args('provinceCode') provinceCode: unknown,
  ): Promise<readonly Town[]> {
    return withOrderOpsErrors(() => this.options.stopdesks(ctx, { provinceCode }));
  }
}

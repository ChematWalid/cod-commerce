import { requirePermission } from '@cod/plugin-rbac/guard';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import { AbandonedCheckoutService, type AbandonedPage } from '../application/abandoned-checkout.service';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { withCodOrderErrors } from './cod-order-error-mapping';
import { listCallerOf } from './list-caller';
import { COD_ORDER_PERMISSIONS } from './permissions';

/** The `abandonedCheckouts` arguments as GraphQL hands them: an absent argument may come as `null`. */
interface AbandonedCheckoutsArgs {
  readonly storeId?: string | null;
  readonly after?: string | null;
  readonly first?: number | null;
}

const orUndefined = <T>(value: T | null | undefined): T | undefined => value ?? undefined;

/** The merchant list of abandoned checkouts on the Admin API (D3419, D3422), beside `codOrders`. */
@Resolver()
export class AbandonedCheckoutsResolver {
  constructor(private readonly abandoned: AbandonedCheckoutService) {}

  /**
   * A keyset page of the business's abandoned checkouts, newest first. A `storeId` must be a store where the caller
   * holds `orders.view`, else `FORBIDDEN` like other tenant misses (D3423); rows show only from stores where they also
   * hold `orders.view-all`, since an abandoned checkout is never assigned (D3446).
   */
  @Query()
  @requirePermission(COD_ORDER_PERMISSIONS.view)
  async abandonedCheckouts(@Ctx() ctx: RequestContext, @Args() args: AbandonedCheckoutsArgs): Promise<AbandonedPage> {
    return withCodOrderErrors(async () =>
      this.abandoned.list(asOperationContext(ctx), {
        caller: listCallerOf(ctx),
        storeId: orUndefined(args.storeId),
        after: orUndefined(args.after),
        first: orUndefined(args.first),
      }),
    );
  }
}

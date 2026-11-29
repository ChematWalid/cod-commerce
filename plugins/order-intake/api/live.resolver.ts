import { requirePermission } from '@cod/plugin-rbac/guard';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { Ctx, type RequestContext } from '@vendure/core';
import { type LiveSnapshot, VisitorService } from '../application/visitor.service';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { withCodOrderErrors } from './cod-order-error-mapping';
import { listCallerOf } from './list-caller';
import { COD_ORDER_PERMISSIONS } from './permissions';

/** The `liveSnapshot` arguments as GraphQL hands them: an absent argument may come as `null`. */
interface LiveSnapshotArgs {
  readonly storeId?: string | null;
}

/** The merchant's live visitor count on the Admin API (D3423), beside `codOrders`. */
@Resolver()
export class LiveSnapshotResolver {
  constructor(private readonly visitors: VisitorService) {}

  /**
   * The devices seen within the last minute on `storeId`, or on every store where the caller holds `orders.view`. A
   * store of another business, an unknown one, or one without `orders.view` answers `FORBIDDEN` like other tenant
   * misses, before any Valkey read (D3423).
   */
  @Query()
  @requirePermission(COD_ORDER_PERMISSIONS.view)
  async liveSnapshot(@Ctx() ctx: RequestContext, @Args() args: LiveSnapshotArgs): Promise<LiveSnapshot> {
    return withCodOrderErrors(async () =>
      this.visitors.liveSnapshot(asOperationContext(ctx), listCallerOf(ctx), args.storeId ?? undefined, new Date()),
    );
  }
}

import { requirePermission } from '@cod/plugin-rbac/guard';
import { tenantOf } from '@cod/plugin-tenancy';
import { vendurePermissionName } from '@cod/shared';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { AdministratorService, Ctx, ForbiddenError, type Permission, type RequestContext } from '@vendure/core';
import { CodOrderQueryService, type CodOrderPage } from '../application/cod-order-query.service';
import type { CodOrderCaller } from '../domain/cod-order-reach';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { withCodOrderErrors } from './cod-order-error-mapping';
import { COD_ORDER_PERMISSIONS } from './permissions';

/** The `codOrders` arguments as GraphQL hands them: an absent argument may come as `null`. */
interface CodOrdersArgs {
  readonly storeId?: string | null;
  readonly status?: string | null;
  readonly after?: string | null;
  readonly first?: number | null;
}

// Custom permissions extend the enum at runtime only, so the compiler cannot know these names.
const VIEW = vendurePermissionName(COD_ORDER_PERMISSIONS.view) as unknown as Permission;
const VIEW_ALL = vendurePermissionName(COD_ORDER_PERMISSIONS.viewAll) as unknown as Permission;
const NO_RELATIONS: never[] = [];

const orUndefined = <T>(value: T | null | undefined): T | undefined => value ?? undefined;

/**
 * The channels on which the session holds `permission`. `@requirePermission` checks the request's channel only, and
 * roles are granted per store set, so the list decides each store from its own channel (pattern of `storeActorOf`).
 */
function channelsHolding(ctx: RequestContext, permission: Permission): string[] {
  const channels = ctx.session?.user?.channelPermissions ?? [];
  return channels.filter((channel) => channel.permissions.includes(permission)).map((channel) => String(channel.id));
}

/** The merchant list of COD orders on the Admin API (D3419): reads only `cod_order`, never Vendure's orders. */
@Resolver()
export class CodOrdersResolver {
  constructor(
    private readonly orders: CodOrderQueryService,
    private readonly administrators: AdministratorService,
  ) {}

  /**
   * A keyset page of the business's COD orders, newest first. A `storeId` must be a store where the caller holds
   * `orders.view`; without it every such store shows. A store shows only the rows assigned to the caller unless they
   * hold `orders.view-all` on that store (D3446).
   */
  @Query()
  @requirePermission(COD_ORDER_PERMISSIONS.view)
  async codOrders(@Ctx() ctx: RequestContext, @Args() args: CodOrdersArgs): Promise<CodOrderPage> {
    return withCodOrderErrors(async () =>
      this.orders.list(asOperationContext(ctx), {
        caller: await this.callerOf(ctx),
        storeId: orUndefined(args.storeId),
        status: orUndefined(args.status),
        after: orUndefined(args.after),
        first: orUndefined(args.first),
      }),
    );
  }

  /** @throws ForbiddenError when no administrator stands behind the session. */
  private async callerOf(ctx: RequestContext): Promise<CodOrderCaller> {
    const { businessId, storeIds } = tenantOf(ctx);
    const userId = ctx.activeUserId;
    const administrator =
      userId === undefined ? undefined : await this.administrators.findOneByUserId(ctx, userId, NO_RELATIONS);
    if (administrator === undefined) throw new ForbiddenError();
    return {
      businessId,
      reachableStoreIds: storeIds,
      viewChannelIds: channelsHolding(ctx, VIEW),
      viewAllChannelIds: channelsHolding(ctx, VIEW_ALL),
      administratorId: String(administrator.id),
    };
  }
}

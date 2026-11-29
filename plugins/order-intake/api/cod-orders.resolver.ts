import { requirePermission } from '@cod/plugin-rbac/guard';
import { tenantOf } from '@cod/plugin-tenancy';
import { vendurePermissionName } from '@cod/shared';
import { Args, Query, Resolver } from '@nestjs/graphql';
import {
  AdministratorService,
  Ctx,
  ForbiddenError,
  type Permission,
  type RequestContext,
  UserInputError,
} from '@vendure/core';
import { CodOrderQueryService, type CodOrderPage } from '../application/cod-order-query.service';
import {
  CodOrderCursorInvalidError,
  CodOrderFilterInvalidError,
  CodOrderStoreRefusedError,
  type CodOrderVisibility,
} from '../domain/cod-order-list';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { COD_ORDER_PERMISSIONS } from './permissions';

/** The `codOrders` arguments as GraphQL hands them: an absent argument may come as `null`. */
interface CodOrdersArgs {
  readonly storeId?: string | null;
  readonly status?: string | null;
  readonly after?: string | null;
  readonly first?: number | null;
}

// Custom permissions extend the enum at runtime only, so the compiler cannot know this name.
const VIEW_ALL = vendurePermissionName(COD_ORDER_PERMISSIONS.viewAll) as unknown as Permission;
const NO_RELATIONS: never[] = [];

const orUndefined = <T>(value: T | null | undefined): T | undefined => value ?? undefined;

/**
 * The one error mapping of the order list: a refused store answers like other tenant misses (`FORBIDDEN`, D3423), a
 * cursor or filter the list does not know a validation error; anything else is rethrown unchanged.
 */
async function withCodOrderErrors<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (error instanceof CodOrderStoreRefusedError) throw new ForbiddenError();
    if (error instanceof CodOrderCursorInvalidError || error instanceof CodOrderFilterInvalidError) {
      throw new UserInputError(error.code);
    }
    throw error;
  }
}

/** The merchant list of COD orders on the Admin API (D3419): reads only `cod_order`, never Vendure's orders. */
@Resolver()
export class CodOrdersResolver {
  constructor(
    private readonly orders: CodOrderQueryService,
    private readonly administrators: AdministratorService,
  ) {}

  /**
   * A keyset page of the business's COD orders, newest first. A `storeId` must be a store the caller can reach;
   * without it every reachable store shows. Without `orders.view-all` only the rows assigned to the caller show.
   */
  @Query()
  @requirePermission(COD_ORDER_PERMISSIONS.view)
  async codOrders(@Ctx() ctx: RequestContext, @Args() args: CodOrdersArgs): Promise<CodOrderPage> {
    const { businessId, storeIds } = tenantOf(ctx);
    const visibility = await this.visibilityOf(ctx);
    return withCodOrderErrors(() =>
      this.orders.list(asOperationContext(ctx), {
        businessId,
        reachableStoreIds: storeIds,
        visibility,
        storeId: orUndefined(args.storeId),
        status: orUndefined(args.status),
        after: orUndefined(args.after),
        first: orUndefined(args.first),
      }),
    );
  }

  /** @throws ForbiddenError when no administrator stands behind a session that lacks `orders.view-all`. */
  private async visibilityOf(ctx: RequestContext): Promise<CodOrderVisibility> {
    if (ctx.userHasPermissions([VIEW_ALL])) return { kind: 'all' };
    const userId = ctx.activeUserId;
    const administrator =
      userId === undefined ? undefined : await this.administrators.findOneByUserId(ctx, userId, NO_RELATIONS);
    if (administrator === undefined) throw new ForbiddenError();
    return { kind: 'assigned', administratorId: String(administrator.id) };
  }
}

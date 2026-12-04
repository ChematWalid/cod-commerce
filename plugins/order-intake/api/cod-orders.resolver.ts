import { requirePermission } from '@cod/plugin-rbac/guard';
import { Args, Query, Resolver } from '@nestjs/graphql';
import { AdministratorService, Ctx, ForbiddenError, type RequestContext } from '@vendure/core';
import { CodOrderQueryService, type CodOrderPage } from '../application/cod-order-query.service';
import type { CodOrderCaller } from '../domain/cod-order-reach';
import { asOperationContext } from '../domain/ports/operation-context.port';
import { withCodOrderErrors } from './cod-order-error-mapping';
import { listCallerOf } from './list-caller';
import { COD_ORDER_PERMISSIONS } from './permissions';

/** The `codOrders` arguments as GraphQL hands them: an absent argument may come as `null`. */
interface CodOrdersArgs {
  readonly storeId?: string | null;
  readonly status?: string | null;
  readonly isDuplicate?: boolean | null;
  readonly after?: string | null;
  readonly first?: number | null;
}

const NO_RELATIONS: never[] = [];

const orUndefined = <T>(value: T | null | undefined): T | undefined => value ?? undefined;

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
        isDuplicate: orUndefined(args.isDuplicate),
        after: orUndefined(args.after),
        first: orUndefined(args.first),
      }),
    );
  }

  /** @throws ForbiddenError when no administrator stands behind the session. */
  private async callerOf(ctx: RequestContext): Promise<CodOrderCaller> {
    const caller = listCallerOf(ctx);
    const userId = ctx.activeUserId;
    const administrator =
      userId === undefined ? undefined : await this.administrators.findOneByUserId(ctx, userId, NO_RELATIONS);
    if (administrator === undefined) throw new ForbiddenError();
    return { ...caller, administratorId: String(administrator.id) };
  }
}

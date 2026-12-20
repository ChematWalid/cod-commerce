import { RequestTenantScope, TenantTransaction, tenantOf } from '@cod/plugin-tenancy';
import type { PermissionKey } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { ACTION_REACH, type ActionCaller, type ActionReachPort } from '../application/action-caller';

/** Runs an order action within the orders it may reach ({@link ActionReachPort}, D3446/D4117). */
@Injectable()
export class ActionStores {
  constructor(
    @Inject(ACTION_REACH) private readonly reach: ActionReachPort<RequestContext>,
    private readonly transactions: TenantTransaction,
  ) {}

  /**
   * Runs `work` in one tenant transaction as the caller limited to the orders they may list on the stores holding
   * `permission`.
   *
   * @throws ForbiddenError when no store holds both `permission` and `orders.view`.
   */
  async run<T>(ctx: RequestContext, permission: PermissionKey, work: (caller: ActionCaller) => Promise<T>): Promise<T> {
    const reach = await this.reach.reachOf(ctx, permission);
    if (reach === undefined) throw new ForbiddenError();
    const { businessId } = tenantOf(ctx);
    return this.transactions.run(ctx, { businessId }, (txCtx) =>
      work({ ...reach, scope: new RequestTenantScope(txCtx, businessId) }),
    );
  }

  /**
   * The stores on which the caller holds each of `permissions` and may list orders (D4117); a permission held nowhere
   * maps to an empty set.
   */
  async holdings(
    ctx: RequestContext,
    permissions: readonly PermissionKey[],
  ): Promise<ReadonlyMap<PermissionKey, ReadonlySet<string>>> {
    const reaches = await Promise.all(permissions.map((permission) => this.reach.reachOf(ctx, permission)));
    return new Map(permissions.map((permission, index) => [permission, new Set(reaches[index]?.storeIds ?? [])]));
  }
}

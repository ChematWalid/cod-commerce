import {
  asOperationContext,
  PlatformStoreLookup,
  RequestTenantScope,
  TenantTransaction,
  tenantOf,
} from '@cod/plugin-tenancy';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import type { ActionCaller } from '../application/order-actions.service';

/**
 * The stores an order action may reach. `@requirePermission` checks the active channel only and roles are granted per
 * store set, so each store is decided from its own channel's permissions (pattern of intake's `listCallerOf`).
 */
@Injectable()
export class ActionStores {
  constructor(
    private readonly lookup: PlatformStoreLookup,
    private readonly transactions: TenantTransaction,
  ) {}

  /** The caller's reachable stores on whose channel the session holds `permission`. */
  async holding(ctx: RequestContext, permission: PermissionKey): Promise<string[]> {
    const { businessId, storeIds } = tenantOf(ctx);
    const name: string = vendurePermissionName(permission);
    const channelIds = new Set(
      (ctx.session?.user?.channelPermissions ?? [])
        .filter((channel) => (channel.permissions as string[]).includes(name))
        .map((channel) => String(channel.id)),
    );
    const stores = await this.lookup.findStoreAccess(asOperationContext(ctx), businessId);
    return stores
      .filter((store) => storeIds.includes(store.id) && channelIds.has(String(store.channelId)))
      .map((store) => String(store.id));
  }

  /**
   * Runs `work` in one tenant transaction as the caller limited to the stores holding `permission`.
   *
   * @throws ForbiddenError when the session holds `permission` on none of the caller's stores.
   */
  async run<T>(ctx: RequestContext, permission: PermissionKey, work: (caller: ActionCaller) => Promise<T>): Promise<T> {
    const storeIds = await this.holding(ctx, permission);
    if (storeIds.length === 0) throw new ForbiddenError();
    const { businessId } = tenantOf(ctx);
    return this.transactions.run(ctx, { businessId }, (txCtx) =>
      work({ scope: new RequestTenantScope(txCtx, businessId), storeIds }),
    );
  }
}

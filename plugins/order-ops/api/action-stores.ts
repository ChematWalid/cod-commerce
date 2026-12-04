import { asOperationContext, PlatformStoreLookup, tenantOf } from '@cod/plugin-tenancy';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';

/**
 * The stores an order action may reach. `@requirePermission` checks the active channel only and roles are granted per
 * store set, so each store is decided from its own channel's permissions (pattern of intake's `listCallerOf`).
 */
@Injectable()
export class ActionStores {
  constructor(private readonly lookup: PlatformStoreLookup) {}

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
}

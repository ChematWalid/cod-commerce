import { asOperationContext, PlatformStoreLookup, RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import { type PermissionKey, type StoreId, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { Permission, RequestContext } from '@vendure/core';
import type { SpamCaller } from '../application/held-orders.service';
import { SPAM_PERMISSIONS } from './permissions';

interface StoreChannel {
  readonly id: StoreId;
  readonly channelId: number;
}

/** The active stores whose channel the session holds `key` on. */
function storesHolding(ctx: RequestContext, stores: readonly StoreChannel[], key: PermissionKey): StoreId[] {
  // Custom permissions extend the enum at runtime only, so the compiler cannot know this name.
  const name = vendurePermissionName(key) as unknown as Permission;
  const channels = (ctx.session?.user?.channelPermissions ?? [])
    .filter((channel) => channel.permissions.includes(name))
    .map((channel) => String(channel.id));
  return stores.filter((store) => channels.includes(String(store.channelId))).map((store) => store.id);
}

/**
 * The spam caller of a request (D4510): its business and, store by store, where its roles grant the spam keys.
 * `@requirePermission` checks the request's active store only; roles are granted per store set, so every other store
 * is decided from its own channel (pattern of `listCallerOf`).
 */
@Injectable()
export class SpamCallers {
  constructor(private readonly lookup: PlatformStoreLookup) {}

  async of(ctx: RequestContext): Promise<SpamCaller> {
    const { businessId, activeStoreId } = tenantOf(ctx);
    const stores = (await this.lookup.findStoreAccess(asOperationContext(ctx), businessId)).filter(
      (store) => store.status === 'active',
    );
    return {
      scope: new RequestTenantScope(ctx, businessId),
      activeStoreId,
      reach: {
        businessStores: stores.map((store) => store.id),
        view: storesHolding(ctx, stores, SPAM_PERMISSIONS.view),
        manage: storesHolding(ctx, stores, SPAM_PERMISSIONS.manage),
        viewPhone: storesHolding(ctx, stores, SPAM_PERMISSIONS.viewPhone),
      },
    };
  }
}

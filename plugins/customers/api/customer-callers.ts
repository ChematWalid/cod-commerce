import { asOperationContext, PlatformStoreLookup, RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import { type PermissionKey, type StoreId, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { Permission, RequestContext } from '@vendure/core';
import type { CustomerCaller } from '../domain/customer-reach';
import { CUSTOMERS_PERMISSIONS as P } from './permissions';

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
 * The customers caller of a request (D4703): its business and, store by store, where its roles grant the keys it
 * reads. `@requirePermission` checks the active store only; roles are per store set, so each store is decided from its
 * own channel (copy of spam's `SpamCallers`).
 */
@Injectable()
export class CustomerCallers {
  constructor(private readonly lookup: PlatformStoreLookup) {}

  async of(ctx: RequestContext): Promise<CustomerCaller> {
    const { businessId } = tenantOf(ctx);
    const stores = (await this.lookup.findStoreAccess(asOperationContext(ctx), businessId)).filter(
      (store) => store.status === 'active',
    );
    return {
      scope: new RequestTenantScope(ctx, businessId),
      reach: {
        businessStores: stores.map((store) => store.id),
        view: storesHolding(ctx, stores, P.view),
        manage: storesHolding(ctx, stores, P.manage),
        viewPhone: storesHolding(ctx, stores, P.viewPhone),
        spamManage: storesHolding(ctx, stores, P.spamManage),
        spamView: storesHolding(ctx, stores, P.spamView),
      },
    };
  }
}

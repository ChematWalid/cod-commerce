import { asOperationContext, PlatformStoreLookup, RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import { type PermissionKey, type TenantScope, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';

function channelIdsHoldingAll(ctx: RequestContext, keys: readonly PermissionKey[]): ReadonlySet<string> {
  const names = keys.map(vendurePermissionName);
  const channels = ctx.session?.user?.channelPermissions ?? [];
  return new Set(
    channels
      .filter((channel) => {
        const held = channel.permissions.map(String);
        return names.every((name) => held.includes(name));
      })
      .map((channel) => String(channel.id)),
  );
}

@Injectable()
export class StudyScopes {
  constructor(private readonly lookup: PlatformStoreLookup) {}

  async ofHolderOnEveryStore(ctx: RequestContext, ...keys: readonly PermissionKey[]): Promise<TenantScope> {
    const { businessId } = tenantOf(ctx);
    const channelIds = channelIdsHoldingAll(ctx, keys);
    const stores = await this.lookup.findStoreAccess(asOperationContext(ctx), businessId);
    const activeStores = stores.filter((store) => store.status === 'active');
    const holdsEverywhere =
      activeStores.length > 0 && activeStores.every((store) => channelIds.has(String(store.channelId)));
    if (!holdsEverywhere) throw new ForbiddenError();
    return new RequestTenantScope(ctx, businessId);
  }
}

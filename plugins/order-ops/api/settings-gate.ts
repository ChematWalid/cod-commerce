import {
  asOperationContext,
  PlatformStoreLookup,
  RequestTenantScope,
  storeActorOf,
  TenantTransaction,
  tenantOf,
} from '@cod/plugin-tenancy';
import { type PermissionKey, type TenantScope, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type Permission, type RequestContext } from '@vendure/core';
import { ORDER_OPS_PERMISSIONS } from './permissions';

/**
 * The store reach of the business-wide settings (D4120): a write needs `store.settings.edit` on every live store and
 * runs in one tenant transaction; the reason counts read the stores holding `orders.view`.
 */
@Injectable()
export class SettingsGate {
  constructor(
    private readonly transactions: TenantTransaction,
    private readonly lookup: PlatformStoreLookup,
  ) {}

  /**
   * Runs `work` in a tenant transaction its stores and activity row join (D66). The settings are one set per business,
   * so the caller must hold `store.settings.edit` on every live store of it, not only the active one (D4120).
   *
   * @throws ForbiddenError when a live store of the business does not hold `store.settings.edit`.
   */
  async write<T>(ctx: RequestContext, work: (scope: TenantScope) => Promise<T>): Promise<T> {
    const holding = channelsHolding(ctx, ORDER_OPS_PERMISSIONS.settingsEdit);
    const live = (await this.storesOf(ctx)).filter((store) => store.status !== 'archived');
    if (!live.every((store) => holding.includes(String(store.channelId)))) throw new ForbiddenError();
    const { businessId } = tenantOf(ctx);
    return this.transactions.run(ctx, { businessId }, (txCtx) => work(new RequestTenantScope(txCtx, businessId)));
  }

  /** The caller's stores whose channel holds `orders.view`: the reach of the reason counts (D4117). */
  async viewStoreIdsOf(ctx: RequestContext): Promise<string[]> {
    const holding = channelsHolding(ctx, ORDER_OPS_PERMISSIONS.view);
    return (await this.storesOf(ctx))
      .filter((store) => holding.includes(String(store.channelId)))
      .map((store) => String(store.id));
  }

  private storesOf(ctx: RequestContext): ReturnType<PlatformStoreLookup['findStoreAccess']> {
    return this.lookup.findStoreAccess(asOperationContext(ctx), tenantOf(ctx).businessId);
  }
}

/** The ids of the session's channels that hold `key`: `@requirePermission` checks the active channel only. */
function channelsHolding(ctx: RequestContext, key: PermissionKey): string[] {
  // Custom permissions extend the enum at runtime only, so the compiler cannot know the name.
  return storeActorOf(ctx, vendurePermissionName(key) as unknown as Permission).channelIds.map(String);
}

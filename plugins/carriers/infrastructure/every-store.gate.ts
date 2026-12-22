import { asOperationContext, PlatformStoreLookup, storeActorOf, tenantOf } from '@cod/plugin-tenancy';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type Permission, type RequestContext } from '@vendure/core';
import type { EveryStoreGate } from '../application/gates';

/** {@link EveryStoreGate} over the session's channels and the business's stores (as order-ops' settings gate, D4113). */
@Injectable()
export class TenancyEveryStoreGate implements EveryStoreGate<RequestContext> {
  constructor(private readonly lookup: PlatformStoreLookup) {}

  async holds(ctx: RequestContext, key: PermissionKey): Promise<boolean> {
    // Custom permissions extend the enum at runtime only, so the compiler cannot know the name.
    const holding = storeActorOf(ctx, vendurePermissionName(key) as unknown as Permission).channelIds.map(String);
    const stores = await this.lookup.findStoreAccess(asOperationContext(ctx), tenantOf(ctx).businessId);
    return stores
      .filter((store) => store.status !== 'archived')
      .every((store) => holding.includes(String(store.channelId)));
  }

  async assertHolds(ctx: RequestContext, key: PermissionKey): Promise<void> {
    if (!(await this.holds(ctx, key))) throw new ForbiddenError();
  }
}

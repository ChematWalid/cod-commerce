import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { Permission, RequestContext } from '@vendure/core';
import { PLATFORM_STORE } from '../application/tokens';
import { asOperationContext } from '../domain/ports/operation-context';
import type { PlatformStorePort } from '../domain/ports/platform-store.port';
import { storeActorOf } from './store-actor';
import { tenantOf } from './tenant-of';

/** What a caller holds on every live store of the business; `@requirePermission` asks the active store only. */
@Injectable()
export class EveryStorePermissions {
  constructor(@Inject(PLATFORM_STORE) private readonly platform: PlatformStorePort) {}

  /** Those of `keys` that no live store lacks; none in a business without a live store. */
  async heldOf<K extends PermissionKey>(ctx: RequestContext, keys: readonly K[]): Promise<ReadonlySet<K>> {
    const stores = await this.platform.findStoreAccess(asOperationContext(ctx), tenantOf(ctx).businessId);
    const live = stores.filter(({ status }) => status !== 'archived').map(({ channelId }) => String(channelId));
    if (live.length === 0) return new Set();
    return new Set(
      keys.filter((key) => {
        const holding = storeActorOf(ctx, vendurePermissionName(key) as unknown as Permission).channelIds.map(String);
        return live.every((channelId) => holding.includes(channelId));
      }),
    );
  }
}

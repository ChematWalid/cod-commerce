import { codOrderScopeOf, listCallerOf } from '@cod/plugin-order-intake';
import { asOperationContext, PlatformStoreLookup, requestContextOf, tenantOf } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { OrderReachPort } from '../application/ports/customers-api.port';

/**
 * {@link OrderReachPort} on intake's order list reach (`codOrderScopeOf`, D3446): the stores where the caller holds
 * `orders.view` with `orders.view-all`. shortcut: an assigned-only store (`orders.view` alone) shows none of the
 * customer's orders rather than the assigned ones; pass the administrator id and an assignee filter to the reader if
 * merchants ask for them there.
 */
@Injectable()
export class IntakeOrderReach implements OrderReachPort {
  constructor(private readonly lookup: PlatformStoreLookup) {}

  async fullStoresOf(scope: TenantScope): Promise<readonly string[]> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A customers scope carries no request context');
    const stores = (await this.lookup.findStoreAccess(asOperationContext(ctx), tenantOf(ctx).businessId)).map(
      (store) => ({ storeId: String(store.id), channelId: String(store.channelId) }),
    );
    return codOrderScopeOf(listCallerOf(ctx), stores)?.allStoreIds ?? [];
  }
}

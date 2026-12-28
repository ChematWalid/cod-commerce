import { tenantOf } from '@cod/plugin-tenancy';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import type { Permission, RequestContext } from '@vendure/core';
import type { CodOrderCaller } from '../domain/cod-order-reach';
import { COD_ORDER_PERMISSIONS, STOCK_WARNINGS_PERMISSION } from './permissions';

/** The two keys of a list: its own rows, and everyone's. */
export interface ListPermissions {
  readonly view: PermissionKey;
  readonly viewAll: PermissionKey;
}

// Custom permissions extend the enum at runtime only, so the compiler cannot know these names.
const permissionOf = (key: PermissionKey): Permission => vendurePermissionName(key) as unknown as Permission;

/**
 * The channels on which the session holds `permission`. `@requirePermission` checks the request's channel only, and
 * roles are granted per store set, so the merchant lists decide each store from its own channel (pattern of
 * `storeActorOf`).
 */
function channelsHolding(ctx: RequestContext, permission: Permission): string[] {
  const channels = ctx.session?.user?.channelPermissions ?? [];
  return channels.filter((channel) => channel.permissions.includes(permission)).map((channel) => String(channel.id));
}

/**
 * The caller of a merchant list (`codOrders`, `abandonedCheckouts`) as the session states it (D3446): the active
 * business, the stores it can reach and the channels holding `orders.view` and `orders.view-all`. No administrator id:
 * `codOrders` adds it for the assigned rows.
 */
export function listCallerOf(ctx: RequestContext, keys: ListPermissions = COD_ORDER_PERMISSIONS): CodOrderCaller {
  const { businessId, storeIds } = tenantOf(ctx);
  return {
    businessId,
    reachableStoreIds: storeIds,
    viewChannelIds: channelsHolding(ctx, permissionOf(keys.view)),
    viewAllChannelIds: channelsHolding(ctx, permissionOf(keys.viewAll)),
    stockWarningChannelIds: channelsHolding(ctx, permissionOf(STOCK_WARNINGS_PERMISSION)),
  };
}

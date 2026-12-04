import { codOrderScopeOf, listCallerOf } from '@cod/plugin-order-intake';
import {
  asOperationContext,
  PlatformStoreLookup,
  RequestTenantScope,
  storeActorOf,
  TenantTransaction,
  tenantOf,
} from '@cod/plugin-tenancy';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, ForbiddenError, type Permission, type RequestContext } from '@vendure/core';
import type { ActionCaller } from '../application/action-caller';

const NO_RELATIONS: never[] = [];

/**
 * The orders an order action may reach: the order list's reach (D3446, intake's `codOrderScopeOf`) narrowed to the
 * stores whose channel holds the action's permission (D4117). `@requirePermission` checks the active channel only and
 * roles are granted per store set, so each store is decided from its own channel's permissions.
 */
@Injectable()
export class ActionStores {
  constructor(
    private readonly lookup: PlatformStoreLookup,
    private readonly transactions: TenantTransaction,
    private readonly administrators: AdministratorService,
  ) {}

  /**
   * Runs `work` in one tenant transaction as the caller limited to the orders they may list on the stores holding
   * `permission`.
   *
   * @throws ForbiddenError when no store holds both `permission` and `orders.view`.
   */
  async run<T>(ctx: RequestContext, permission: PermissionKey, work: (caller: ActionCaller) => Promise<T>): Promise<T> {
    const reach = await this.reachOf(ctx, permission);
    if (reach === undefined) throw new ForbiddenError();
    const { businessId } = tenantOf(ctx);
    return this.transactions.run(ctx, { businessId }, (txCtx) =>
      work({ ...reach, scope: new RequestTenantScope(txCtx, businessId) }),
    );
  }

  private async reachOf(ctx: RequestContext, permission: PermissionKey): Promise<Omit<ActionCaller, 'scope'> | undefined> {
    // Custom permissions extend the enum at runtime only, so the compiler cannot know the name.
    const holding = storeActorOf(ctx, vendurePermissionName(permission) as unknown as Permission).channelIds.map(String);
    const stores = (await this.lookup.findStoreAccess(asOperationContext(ctx), tenantOf(ctx).businessId))
      .filter((store) => holding.includes(String(store.channelId)))
      .map((store) => ({ storeId: String(store.id), channelId: String(store.channelId) }));
    const list = listCallerOf(ctx);
    const assignedOnly = list.viewChannelIds.some((id) => !list.viewAllChannelIds.includes(id));
    const administratorId = assignedOnly ? await this.administratorIdOf(ctx) : undefined;
    const scope = codOrderScopeOf({ ...list, administratorId }, stores);
    if (scope === undefined) return undefined;
    return { storeIds: [...scope.allStoreIds, ...(scope.assigned?.storeIds ?? [])], assigned: scope.assigned };
  }

  private async administratorIdOf(ctx: RequestContext): Promise<string | undefined> {
    const userId = ctx.activeUserId;
    const administrator =
      userId === undefined ? undefined : await this.administrators.findOneByUserId(ctx, userId, NO_RELATIONS);
    return administrator === undefined ? undefined : String(administrator.id);
  }
}

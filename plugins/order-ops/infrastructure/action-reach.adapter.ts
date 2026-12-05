import { codOrderScopeOf, listCallerOf } from '@cod/plugin-order-intake';
import { asOperationContext, PlatformStoreLookup, storeActorOf, tenantOf } from '@cod/plugin-tenancy';
import { type PermissionKey, vendurePermissionName } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { AdministratorService, type Permission, type RequestContext } from '@vendure/core';
import type { ActionCaller, ActionReachPort } from '../application/action-caller';
import { administratorIdOf } from './settings-activity.adapter';

/**
 * {@link ActionReachPort} on intake's order list reach (`codOrderScopeOf`, D3446) narrowed to the stores whose channel
 * holds the action's permission (D4117). `@requirePermission` checks the active channel only and roles are granted per
 * store set, so each store is decided from its own channel's permissions.
 */
@Injectable()
export class ActionReach implements ActionReachPort<RequestContext> {
  constructor(
    private readonly lookup: PlatformStoreLookup,
    private readonly administrators: AdministratorService,
  ) {}

  async reachOf(ctx: RequestContext, permission: PermissionKey): Promise<Omit<ActionCaller, 'scope'> | undefined> {
    // Custom permissions extend the enum at runtime only, so the compiler cannot know the name.
    const holding = storeActorOf(ctx, vendurePermissionName(permission) as unknown as Permission).channelIds.map(
      String,
    );
    const stores = (await this.lookup.findStoreAccess(asOperationContext(ctx), tenantOf(ctx).businessId))
      .filter((store) => holding.includes(String(store.channelId)))
      .map((store) => ({ storeId: String(store.id), channelId: String(store.channelId) }));
    const list = listCallerOf(ctx);
    const assignedOnly = list.viewChannelIds.some((id) => !list.viewAllChannelIds.includes(id));
    const administratorId = assignedOnly ? await this.assigneeIdOf(ctx) : undefined;
    const scope = codOrderScopeOf({ ...list, administratorId }, stores);
    if (scope === undefined) return undefined;
    return { storeIds: [...scope.allStoreIds, ...(scope.assigned?.storeIds ?? [])], assigned: scope.assigned };
  }

  private async assigneeIdOf(ctx: RequestContext): Promise<string | undefined> {
    const id = await administratorIdOf(this.administrators, ctx);
    return id === null ? undefined : String(id);
  }
}

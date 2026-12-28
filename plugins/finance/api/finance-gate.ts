import { EveryStorePermissions, RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import { FEATURE_KEYS, type PermissionKey, requireFeature } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { SEES_BALANCES } from './permissions';

@Injectable()
export class FinanceGate {
  constructor(private readonly permissions: EveryStorePermissions) {}

  async require(ctx: RequestContext, ...keys: readonly PermissionKey[]): Promise<void> {
    if (!(await this.holds(ctx, keys))) throw new ForbiddenError();
    await requireFinance(ctx);
  }

  async requireAny(ctx: RequestContext, keys: readonly PermissionKey[]): Promise<void> {
    if ((await this.permissions.heldOf(ctx, keys)).size === 0) throw new ForbiddenError();
    await requireFinance(ctx);
  }

  seesBalances(ctx: RequestContext): Promise<boolean> {
    return this.holds(ctx, SEES_BALANCES);
  }

  private async holds(ctx: RequestContext, keys: readonly PermissionKey[]): Promise<boolean> {
    const held = await this.permissions.heldOf(ctx, keys);
    return keys.every((key) => held.has(key));
  }
}

const requireFinance = (ctx: RequestContext): Promise<void> =>
  requireFeature(FEATURE_KEYS.Finance, new RequestTenantScope(ctx, tenantOf(ctx).businessId));

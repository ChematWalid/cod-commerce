import { EveryStorePermissions, RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import { DomainError, FEATURE_KEYS, type PermissionKey, requireFeature } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import { SEES_BALANCES } from './permissions';

export interface FinanceAccess {
  readonly seesBalances: boolean;
  readonly holds: (key: PermissionKey) => boolean;
}

class PermissionNotLookedUpError extends DomainError {
  readonly code = 'finance.permission-not-looked-up';

  constructor(key: PermissionKey) {
    super(`The gate was not asked to look up ${key}`);
  }
}

@Injectable()
export class FinanceGate {
  constructor(private readonly permissions: EveryStorePermissions) {}

  require(ctx: RequestContext, ...keys: readonly PermissionKey[]): Promise<FinanceAccess> {
    return this.accessOf(ctx, keys, (holds) => keys.every(holds));
  }

  requireAny(ctx: RequestContext, keys: readonly PermissionKey[]): Promise<FinanceAccess> {
    return this.accessOf(ctx, keys, (holds) => keys.some(holds));
  }

  requireAsking(
    ctx: RequestContext,
    keys: readonly PermissionKey[],
    asked: readonly PermissionKey[],
  ): Promise<FinanceAccess> {
    return this.accessOf(ctx, [...keys, ...asked], (holds) => keys.every(holds));
  }

  private async accessOf(
    ctx: RequestContext,
    keys: readonly PermissionKey[],
    isEnough: (holds: (key: PermissionKey) => boolean) => boolean,
  ): Promise<FinanceAccess> {
    const lookedUp: readonly PermissionKey[] = [...keys, ...SEES_BALANCES];
    const held = await this.permissions.heldOf(ctx, lookedUp);
    const holds = (key: PermissionKey): boolean => {
      if (!lookedUp.includes(key)) throw new PermissionNotLookedUpError(key);
      return held.has(key);
    };
    if (!isEnough(holds)) throw new ForbiddenError();
    await requireFinance(ctx);
    return { seesBalances: SEES_BALANCES.every(holds), holds };
  }
}

const requireFinance = (ctx: RequestContext): Promise<void> =>
  requireFeature(FEATURE_KEYS.Finance, new RequestTenantScope(ctx, tenantOf(ctx).businessId));

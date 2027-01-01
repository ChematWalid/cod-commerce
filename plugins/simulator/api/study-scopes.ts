import { EveryStorePermissions, RequestTenantScope, tenantOf } from '@cod/plugin-tenancy';
import type { PermissionKey, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';

@Injectable()
export class StudyScopes {
  constructor(private readonly permissions: EveryStorePermissions) {}

  async ofHolderOnEveryStore(ctx: RequestContext, ...keys: readonly PermissionKey[]): Promise<TenantScope> {
    const held = await this.permissions.heldOf(ctx, keys);
    if (!keys.every((key) => held.has(key))) throw new ForbiddenError();
    return new RequestTenantScope(ctx, tenantOf(ctx).businessId);
  }

  async isHeldOnEveryStore(ctx: RequestContext, key: PermissionKey): Promise<boolean> {
    return (await this.permissions.heldOf(ctx, [key])).has(key);
  }
}

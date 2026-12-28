import { EveryStorePermissions } from '@cod/plugin-tenancy';
import type { PermissionKey } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ForbiddenError, type RequestContext } from '@vendure/core';
import type { EveryStoreGate } from '../application/gates';

/** {@link EveryStoreGate} over tenancy's check of every live store. */
@Injectable()
export class TenancyEveryStoreGate implements EveryStoreGate<RequestContext> {
  constructor(private readonly permissions: EveryStorePermissions) {}

  async holds(ctx: RequestContext, key: PermissionKey): Promise<boolean> {
    return (await this.permissions.heldOf(ctx, [key])).has(key);
  }

  async assertHolds(ctx: RequestContext, key: PermissionKey): Promise<void> {
    if (!(await this.holds(ctx, key))) throw new ForbiddenError();
  }
}

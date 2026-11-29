import { StorefrontStoreContexts, storefrontStoreOf } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import { SpoolScopeMismatchError } from '../domain/errors';
import type { IntakeScope } from '../domain/intake';
import type { SpoolStoreContextPort } from '../domain/ports/intake-spool.port';
import { asOperationContext, type OperationContext } from '../domain/ports/operation-context.port';

/**
 * {@link SpoolStoreContextPort} over tenancy's storefront contexts: the same context the store route's guard builds
 * (D3201), for an active store of an active business only. The store id comes from the spool entry, which the intake
 * wrote from the signed request; an entry whose business does not own the store is refused (dead-lettered).
 */
@Injectable()
export class TenancySpoolStoreContexts implements SpoolStoreContextPort {
  constructor(private readonly storefronts: StorefrontStoreContexts) {}

  async contextOf(scope: IntakeScope): Promise<OperationContext | null> {
    const ctx = await this.storefronts.forStore(scope.storeId);
    if (ctx === undefined) return null;
    if (storefrontStoreOf(ctx).businessId !== scope.businessId) throw new SpoolScopeMismatchError();
    return asOperationContext(ctx);
  }
}

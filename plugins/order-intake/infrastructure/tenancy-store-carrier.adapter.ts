import { findStorefrontStore, RequestTenantScope, StoreCarrierDefaults } from '@cod/plugin-tenancy';
import { Injectable } from '@nestjs/common';
import type { IntakeScope } from '../domain/intake';
import type { OperationContext } from '../domain/ports/operation-context.port';
import type { StoreCarrierPort } from '../domain/ports/store-carrier.port';
import { toRequestContext } from './request-context';

/**
 * {@link StoreCarrierPort} over tenancy. A buyer's submit, a spool replay and a hold release run on a storefront context,
 * which already read the store's row, so only an order staff place costs a query.
 */
@Injectable()
export class TenancyStoreCarrier implements StoreCarrierPort {
  constructor(private readonly defaults: StoreCarrierDefaults) {}

  async defaultOf(ctx: OperationContext, { businessId, storeId }: IntakeScope): Promise<string | null> {
    const requestContext = toRequestContext(ctx);
    const served = findStorefrontStore(requestContext);
    if (served?.storeId === storeId && served.businessId === businessId) return served.defaultCarrierId;
    return this.defaults.defaultOf(new RequestTenantScope(requestContext, businessId), storeId);
  }
}

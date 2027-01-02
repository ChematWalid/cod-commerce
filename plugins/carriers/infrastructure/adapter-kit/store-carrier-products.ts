import { PlatformStoreLookup } from '@cod/plugin-tenancy';
import { type TenantScope, toBusinessId, toSnowflake } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type {
  CarrierProductMaker,
  CarrierProductOwner,
  CarrierProducts,
} from '../../domain/ports/carrier-products.port';
import { CarrierProductRepository } from '../carrier-product.repository';
import { CarrierWorkerScopes } from '../worker-scopes';

/** {@link CarrierProducts} in the scope of the store's business, which an adapter is never told. */
@Injectable()
export class StoreCarrierProducts implements CarrierProducts {
  constructor(
    @Inject(PlatformStoreLookup) private readonly stores: Pick<PlatformStoreLookup, 'findById'>,
    @Inject(CarrierWorkerScopes) private readonly scopes: Pick<CarrierWorkerScopes, 'of'>,
    @Inject(CarrierProductRepository) private readonly products: Pick<CarrierProductRepository, 'idsOf' | 'save'>,
  ) {}

  async idsOf(
    { storeId, accountId }: CarrierProductOwner,
    variantIds: readonly string[],
  ): Promise<ReadonlyMap<string, string> | null> {
    const scope = await this.scopeOf(storeId);
    return scope === null ? null : this.products.idsOf(scope, accountId, variantIds);
  }

  async save(
    { storeId, accountId, loginStamp }: CarrierProductMaker,
    variantId: string,
    carrierProductId: string,
  ): Promise<string | null> {
    const scope = await this.scopeOf(storeId);
    if (scope === null) return null;
    return this.products.save(scope, { carrierAccountId: accountId, loginStamp, variantId, carrierProductId });
  }

  private async scopeOf(storeId: string): Promise<TenantScope | null> {
    const store = await this.stores.findById(toSnowflake(storeId));
    return store === null ? null : this.scopes.of(toBusinessId(store.businessId));
  }
}

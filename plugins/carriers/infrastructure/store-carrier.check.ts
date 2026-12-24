import {
  type OperationContext,
  RequestTenantScope,
  STORE_REFERENCE_CHECK_REGISTRAR,
  type StoreReferenceCheck,
  type StoreReferenceCheckRegistrar,
  type StoreReferenceScope,
} from '@cod/plugin-tenancy';
import type { Snowflake } from '@cod/shared';
import { Inject, Injectable, type OnApplicationBootstrap } from '@nestjs/common';
import type { RequestContext } from '@vendure/core';
import { CarrierAdapterRegistry } from '../application/adapter-registry';
import { CarrierAccountRepository } from './carrier-account.repository';

/**
 * The carrier {@link StoreReferenceCheck} (D3111, D5105): a store may default to any live account of its business
 * whose carrier can take parcels. The account is held `FOR SHARE` in the store update's transaction, so a delete waits
 * and then clears the new default (M13).
 */
@Injectable()
export class StoreCarrierCheck implements StoreReferenceCheck, OnApplicationBootstrap {
  readonly kind = 'carrier';

  constructor(
    @Inject(STORE_REFERENCE_CHECK_REGISTRAR) private readonly registrar: StoreReferenceCheckRegistrar,
    private readonly accounts: CarrierAccountRepository,
    private readonly adapters: CarrierAdapterRegistry,
  ) {}

  onApplicationBootstrap(): void {
    this.registrar.register(this);
  }

  async exists(ctx: OperationContext, { businessId }: StoreReferenceScope, id: Snowflake): Promise<boolean> {
    const scope = new RequestTenantScope(ctx as unknown as RequestContext, businessId);
    const [account] = await this.accounts.shareAll(scope, [id]);
    return account !== undefined && this.adapters.find(account.system)?.capabilities.connectOnly !== true;
  }
}

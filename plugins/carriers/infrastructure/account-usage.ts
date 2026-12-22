import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { AccountUsage } from '../domain/ports/account-guards.port';
import { ParcelEntity } from './parcel.entity';

/**
 * The one place that says whether a carrier account is in use (M13): a parcel is being dispatched with it. P5.S2 adds
 * its open parcel actions here. The caller holds the account's row lock.
 */
@Injectable()
export class CarrierAccountUsage implements AccountUsage {
  private readonly parcels: TenantRepository<ParcelEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.parcels = repositories.for(ParcelEntity);
  }

  async isInUse(scope: TenantScope, accountId: string): Promise<boolean> {
    return (await this.parcels.count(scope, { carrierAccountId: accountId, state: 'dispatching' })) > 0;
  }
}

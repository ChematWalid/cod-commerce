import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { AccountUsage } from '../domain/ports/account-guards.port';
import { ParcelActionEntity } from './parcel-action.entity';
import { ParcelEntity } from './parcel.entity';

/**
 * The one place that says whether a carrier account is in use (M13): a parcel is being dispatched with it, or
 * something is being asked of it about one (P5.S2). The caller holds the account's row lock.
 */
@Injectable()
export class CarrierAccountUsage implements AccountUsage {
  private readonly parcels: TenantRepository<ParcelEntity>;
  private readonly actions: TenantRepository<ParcelActionEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.parcels = repositories.for(ParcelEntity);
    this.actions = repositories.for(ParcelActionEntity);
  }

  async isInUse(scope: TenantScope, accountId: string): Promise<boolean> {
    const carrierAccountId = accountId;
    if ((await this.parcels.count(scope, { carrierAccountId, state: 'dispatching' })) > 0) return true;
    return (await this.actions.count(scope, { carrierAccountId, status: 'open' })) > 0;
  }
}

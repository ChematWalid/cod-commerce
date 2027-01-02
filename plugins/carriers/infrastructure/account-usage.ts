import { asOperationContext, CarrierSyncService } from '@cod/plugin-delivery-pricing';
import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import { type TenantScope, toSnowflake } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { AccountUsage } from '../domain/ports/account-guards.port';
import { ParcelActionEntity } from './parcel-action.entity';
import { ParcelEntity } from './parcel.entity';
import { ParcelRepository } from './parcel.repository';
import { contextOf } from './scope-context';

/**
 * The one place that says whether a carrier account is in use (M13): a parcel is being dispatched with it,
 * something is being asked of it about one (P5.S2), or a fee group names it (issue 622). The caller holds the account's
 * row lock, which a save that names it waits for.
 */
@Injectable()
export class CarrierAccountUsage implements AccountUsage {
  private readonly parcels: TenantRepository<ParcelEntity>;
  private readonly actions: TenantRepository<ParcelActionEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly prices: CarrierSyncService,
    private readonly sent: ParcelRepository,
  ) {
    this.parcels = repositories.for(ParcelEntity);
    this.actions = repositories.for(ParcelActionEntity);
  }

  async isInUse(scope: TenantScope, accountId: string): Promise<boolean> {
    const carrierAccountId = accountId;
    if ((await this.parcels.count(scope, { carrierAccountId, state: 'dispatching' })) > 0) return true;
    if ((await this.actions.count(scope, { carrierAccountId, status: 'open' })) > 0) return true;
    return this.prices.isNamed(asOperationContext(contextOf(scope)), scope, toSnowflake(accountId));
  }

  parcelsAwaitingAnswer(scope: TenantScope, accountId: string): Promise<number> {
    return this.sent.awaitingAnswerAt(scope, accountId);
  }

  parcelsOnTheWay(scope: TenantScope, accountId: string): Promise<number> {
    return this.sent.parcelsOnTheWay(scope, accountId);
  }
}

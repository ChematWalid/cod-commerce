import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { isSnowflake, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { IsNull } from 'typeorm';
import { CarrierAccountEntity } from './carrier-account.entity';

/** What connecting a carrier sets; refund rates have their own route (D5106). */
export type NewCarrierAccount = Pick<
  CarrierAccountEntity,
  | 'system'
  | 'name'
  | 'autoValidate'
  | 'writeOpeningNote'
  | 'openingAllowed'
  | 'overweightAllowanceKg'
  | 'overweightRate'
  | 'volumetricAllowance'
  | 'config'
  | 'assigneeId'
  | 'webhookKey'
>;

/** The business's `carrier_account` rows through `TenantRepository` (ADR 0002); a soft-deleted one is not found. */
@Injectable()
export class CarrierAccountRepository {
  private readonly accounts: TenantRepository<CarrierAccountEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.accounts = repositories.for(CarrierAccountEntity);
  }

  /** Adds an active account and returns its id. */
  async insert(scope: TenantScope, account: NewCarrierAccount): Promise<string> {
    const id = this.ids.next();
    const now = new Date();
    await this.accounts.insert(scope, {
      ...account,
      id,
      storeId: null,
      status: 'active',
      createdAt: now,
      updatedAt: now,
    });
    return id;
  }

  /** The business's account, or null when it has none by that id. */
  async find(scope: TenantScope, id: string): Promise<CarrierAccountEntity | null> {
    return isSnowflake(id) ? this.accounts.findOne(scope, { id, deletedAt: IsNull() }) : null;
  }
}

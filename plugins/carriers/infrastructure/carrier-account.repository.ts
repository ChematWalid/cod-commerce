import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import { isSnowflake, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { IsNull } from 'typeorm';
import type { CarrierAccountPatch, CarrierAccountStore, NewCarrierAccount } from '../domain/ports/account-store.port';
import type { SharedAccounts } from '../domain/ports/order-carrier.port';
import { CarrierAccountEntity } from './carrier-account.entity';

/**
 * Now, or one millisecond past the last save when the clock has not moved (or went back): a `Date` keeps milliseconds
 * only, and two saves must never look like one (`isSameSave`).
 */
const NEXT_SAVE_TIME = `GREATEST(date_trunc('milliseconds', clock_timestamp()), "updatedAt" + interval '1 millisecond')`;

/** The business's `carrier_account` rows through `TenantRepository` (ADR 0002); a soft-deleted one is not found. */
@Injectable()
export class CarrierAccountRepository implements CarrierAccountStore, SharedAccounts {
  private readonly accounts: TenantRepository<CarrierAccountEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.accounts = repositories.for(CarrierAccountEntity);
  }

  newId(): string {
    return this.ids.next();
  }

  /** Adds an active account. */
  async insert(scope: TenantScope, account: NewCarrierAccount): Promise<void> {
    const now = new Date();
    await this.accounts.insert(scope, { ...account, storeId: null, status: 'active', createdAt: now, updatedAt: now });
  }

  async list(scope: TenantScope): Promise<CarrierAccountEntity[]> {
    return this.accounts.find(scope, { where: { deletedAt: IsNull() }, order: { id: 'ASC' } });
  }

  /** The business's account, or null when it has none by that id. */
  async find(scope: TenantScope, id: string): Promise<CarrierAccountEntity | null> {
    return isSnowflake(id) ? this.accounts.findOne(scope, { id, deletedAt: IsNull() }) : null;
  }

  lock(scope: TenantScope, id: string): Promise<CarrierAccountEntity | null> {
    return this.locked(scope, id, 'pessimistic_write');
  }

  async share(scope: TenantScope, id: string): Promise<boolean> {
    return (await this.locked(scope, id, 'pessimistic_read')) !== null;
  }

  async update(scope: TenantScope, id: string, patch: CarrierAccountPatch): Promise<void> {
    await this.accounts.update(scope, { id }, { ...patch, updatedAt: () => NEXT_SAVE_TIME });
  }

  async markDeleted(scope: TenantScope, id: string): Promise<void> {
    await this.accounts.update(scope, { id }, { deletedAt: new Date() });
  }

  /** A row deleted by the transaction this one waited for is not found: Postgres checks the condition again. */
  private async locked(
    scope: TenantScope,
    id: string,
    mode: 'pessimistic_read' | 'pessimistic_write',
  ): Promise<CarrierAccountEntity | null> {
    if (!isSnowflake(id)) return null;
    return tenantQuery(scope, this.accounts, 'account')
      .andWhere('account.id = :id AND account.deletedAt IS NULL', { id })
      .setLock(mode)
      .getOne();
  }
}

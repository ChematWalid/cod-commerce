import {
  requestContextOf,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { LessThan, MoreThan } from 'typeorm';
import type { CustomerStore } from '../application/ports/customer-projection.port';
import type { CustomerCounterPatch, CustomerStandingPatch } from '../domain/customer-row';
import { CustomerEntity } from './customer.entity';

/**
 * The one raw statement of this file (a `RAW_DATA_ACCESS_FILES` entry), bound to the scope's business: the row lock.
 * `TenantRepository.insert` cannot say `ON CONFLICT`; this upsert creates the phone's row when missing and, in both
 * cases, takes its row lock until the transaction ends, so two recounts of one phone take turns (D4700).
 */
const LOCK_ROW_SQL =
  'INSERT INTO "cod_customer" ("id", "businessId", "phoneE164", "createdAt", "updatedAt") VALUES ($1, $2, $3, $4, $4) ' +
  'ON CONFLICT ("businessId", "phoneE164") DO UPDATE SET "updatedAt" = EXCLUDED."updatedAt"';

/** {@link CustomerStore} on `cod_customer`; every write but the lock goes through `TenantRepository` (ADR 0002). */
@Injectable()
export class PgCustomerStore implements CustomerStore {
  private readonly customers: TenantRepository<CustomerEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly connection: TransactionalConnection,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.customers = repositories.for(CustomerEntity);
  }

  async lock(scope: TenantScope, phoneE164: string): Promise<void> {
    const ctx = requestContextOf(scope);
    if (ctx === undefined) throw new Error('A customers scope carries no request context');
    await this.connection
      .getRepository(ctx, CustomerEntity)
      .query(LOCK_ROW_SQL, [this.ids.next(), scope.businessId, phoneE164, new Date()]);
  }

  async writeCounters(scope: TenantScope, phoneE164: string, patch: CustomerCounterPatch): Promise<void> {
    await this.customers.update(scope, { phoneE164 }, { ...patch, updatedAt: new Date() });
  }

  async writeStanding(scope: TenantScope, phoneE164: string, patch: CustomerStandingPatch): Promise<void> {
    await this.customers.update(scope, { phoneE164 }, { ...patch, updatedAt: new Date() });
  }

  async clearIdleContact(scope: TenantScope, phoneE164: string): Promise<void> {
    const idle = { phoneE164, isBanned: false, internalNote: '' };
    await this.customers.update(scope, idle, { name: null, wilayaCode: null, communeOns: null });
  }

  async untouchedSince(scope: TenantScope, since: Date, after: string | null, limit: number): Promise<string[]> {
    const rows = await this.customers.find(scope, {
      select: { phoneE164: true },
      where: { updatedAt: LessThan(since), ...(after === null ? {} : { phoneE164: MoreThan(after) }) },
      order: { phoneE164: 'ASC' },
      take: limit,
    });
    return rows.map((row) => row.phoneE164);
  }
}

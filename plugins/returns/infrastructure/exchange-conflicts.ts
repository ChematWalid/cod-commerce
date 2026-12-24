import {
  EXCHANGE_CONFLICT_REGISTRAR,
  type ExchangeConflictRegistrar,
  type ExchangeConflicts,
} from '@cod/plugin-order-ops';
import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable, type OnModuleInit } from '@nestjs/common';
import { ReturnRecordEntity } from './return-record.entity';

/** Tells the order page of an exchange that was delivered while its return could not reopen, on both orders (R19). */
@Injectable()
export class ExchangeConflictLookup implements ExchangeConflicts, OnModuleInit {
  private readonly records: TenantRepository<ReturnRecordEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(EXCHANGE_CONFLICT_REGISTRAR) private readonly registrar: ExchangeConflictRegistrar,
  ) {
    this.records = repositories.for(ReturnRecordEntity);
  }

  onModuleInit(): void {
    this.registrar.register(this);
  }

  async conflictOf(scope: TenantScope, codOrderId: string): Promise<string | null> {
    const record = await tenantQuery(scope, this.records, 'record')
      .andWhere('record.conflictAt IS NOT NULL')
      .andWhere('(record.codOrderId = :codOrderId OR record.exchangeOrderId = :codOrderId)', { codOrderId })
      .orderBy('record.conflictAt', 'DESC')
      .limit(1)
      .getOne();
    if (record === null) return null;
    return record.codOrderId === codOrderId ? record.exchangeOrderId : record.codOrderId;
  }
}

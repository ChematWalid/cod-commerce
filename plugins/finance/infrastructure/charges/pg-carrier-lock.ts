import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { CarrierLock } from '../../domain/ports/carrier-lock.port';
import { contextOf } from '../scope-context';
import { CarrierChargeEntryEntity } from './carrier-charge-entry.entity';

const CARRIER_LOCK_SQL = "SELECT pg_advisory_xact_lock(hashtextextended('finance-carrier:' || $1, 0))";

@Injectable()
export class PgCarrierLock implements CarrierLock {
  constructor(private readonly connection: TransactionalConnection) {}

  async hold(tx: TenantScope, carrierAccountId: string): Promise<void> {
    await this.connection
      .getRepository(contextOf(tx), CarrierChargeEntryEntity)
      .query(CARRIER_LOCK_SQL, [carrierAccountId]);
  }
}

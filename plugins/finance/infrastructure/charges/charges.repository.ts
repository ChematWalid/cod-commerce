import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { ChargeEntry, NewCharge } from '../../domain/charges/charge';
import { FinanceTransactionRequiredError } from '../../domain/errors';
import type { PageWindow } from '../../domain/page';
import type { Charges } from '../../domain/ports/charges.port';
import { newestFirst } from '../newest-first';
import { CarrierChargeEntryEntity } from './carrier-charge-entry.entity';
import { PgCarrierLock } from './pg-carrier-lock';

const entryOf = (row: CarrierChargeEntryEntity): ChargeEntry => ({
  id: row.id,
  carrierAccountId: row.carrierAccountId,
  occurredAt: row.occurredAt,
  kind: row.kind,
  amount: Number(row.amount),
  storeId: row.storeId,
  codOrderId: row.codOrderId,
  parcelId: row.parcelId,
  aboutEntryId: row.aboutEntryId,
  actorId: row.actorId === null ? null : String(row.actorId),
  note: row.note,
});

@Injectable()
export class ChargesRepository implements Charges {
  private readonly entries: TenantRepository<CarrierChargeEntryEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
    private readonly lock: PgCarrierLock,
  ) {
    this.entries = repositories.for(CarrierChargeEntryEntity);
  }

  async append(tx: TenantScope, { amount, ...facts }: NewCharge): Promise<string> {
    if (!this.entries.inTransaction(tx)) throw new FinanceTransactionRequiredError();
    await this.lock.hold(tx, facts.carrierAccountId);
    const id = this.ids.next();
    await this.entries.insert(tx, { ...facts, id, amount: String(amount), createdAt: new Date() });
    return id;
  }

  async open(scope: TenantScope, carrierAccountId: string): Promise<bigint> {
    const sum = await tenantQuery(scope, this.entries, 'entry')
      .select('COALESCE(SUM(entry.amount), 0)', 'open')
      .andWhere('entry.carrierAccountId = :carrierAccountId', { carrierAccountId })
      .getRawOne<{ open: string }>();
    return BigInt(sum?.open ?? 0);
  }

  async find(scope: TenantScope, carrierAccountId: string, id: string): Promise<ChargeEntry | null> {
    const row = await this.entries.findOne(scope, { id, carrierAccountId });
    return row === null ? null : entryOf(row);
  }

  async about(scope: TenantScope, entryId: string): Promise<readonly ChargeEntry[]> {
    return (await this.entries.find(scope, { where: { aboutEntryId: entryId } })).map(entryOf);
  }

  async newestFirst(scope: TenantScope, carrierAccountId: string, window: PageWindow): Promise<readonly ChargeEntry[]> {
    const ofCarrier = tenantQuery(scope, this.entries, 'entry').andWhere('entry.carrierAccountId = :carrierAccountId', {
      carrierAccountId,
    });
    return (await newestFirst(ofCarrier, window).getMany()).map(entryOf);
  }
}

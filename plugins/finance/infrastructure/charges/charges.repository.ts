import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { Any, type SelectQueryBuilder } from 'typeorm';
import {
  type ChargeEntry,
  type NewCharge,
  NO_CHARGES,
  type OpenCharges,
  PAYING_CHARGE_KINDS,
} from '../../domain/charges/charge';
import type { ChargesOnDay } from '../../domain/collections/settled-charges';
import { FinanceTransactionRequiredError } from '../../domain/errors';
import type { PageWindow } from '../../domain/page';
import type { Charges } from '../../domain/ports/charges.port';
import { CarrierCollectionOrderEntity } from '../collections/carrier-collection-order.entity';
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

const madeSql = (column: string): string => `COALESCE(undone."${column}", entry."${column}")`;
const MADE_AT_SQL = madeSql('occurredAt');
const MADE_AMOUNT_SQL = madeSql('amount');
const PAID_SINCE_SQL = `${MADE_AT_SQL} >= :day AND ${madeSql('kind')} = ANY(:paying)`;
const sumWhereSql = (condition: string): string => `COALESCE(SUM(entry."amount") FILTER (WHERE ${condition}), 0)`;

interface Sum {
  readonly open: string;
  readonly entryCount: string;
}

const openOf = ({ open, entryCount }: Sum): OpenCharges => ({ amount: BigInt(open), entryCount: Number(entryCount) });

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

  async open(scope: TenantScope, carrierAccountId: string): Promise<OpenCharges> {
    const sum = await this.summed(scope, carrierAccountId).getRawOne<Sum>();
    return sum === undefined ? NO_CHARGES : openOf(sum);
  }

  async onDay(scope: TenantScope, carrierAccountId: string, day: Date): Promise<ChargesOnDay> {
    const sums = await this.summed(scope, carrierAccountId)
      .leftJoin(
        CarrierChargeEntryEntity,
        'undone',
        `undone."businessId" = entry."businessId" AND undone.id = entry."aboutEntryId" AND entry.kind = 'undo'`,
      )
      .select(sumWhereSql(`${MADE_AT_SQL} < :day`), 'position')
      .addSelect(sumWhereSql(`${PAID_SINCE_SQL} AND ${MADE_AMOUNT_SQL} < 0`), 'paidDownSince')
      .addSelect(sumWhereSql(`${PAID_SINCE_SQL} AND ${MADE_AMOUNT_SQL} > 0`), 'paidUpSince')
      .setParameters({ day, paying: PAYING_CHARGE_KINDS })
      .getRawOne<Record<keyof ChargesOnDay, string>>();
    return {
      position: Number(sums?.position ?? 0),
      paidDownSince: Number(sums?.paidDownSince ?? 0),
      paidUpSince: Number(sums?.paidUpSince ?? 0),
    };
  }

  async openByCarrier(scope: TenantScope): Promise<ReadonlyMap<string, OpenCharges>> {
    const sums = await tenantQuery(scope, this.entries, 'entry')
      .select('entry.carrierAccountId', 'carrierAccountId')
      .addSelect('SUM(entry.amount)', 'open')
      .addSelect('COUNT(*)', 'entryCount')
      .groupBy('entry.carrierAccountId')
      .getRawMany<Sum & { readonly carrierAccountId: string }>();
    return new Map(sums.map((sum) => [sum.carrierAccountId, openOf(sum)]));
  }

  async ofCollection(scope: TenantScope, collectionId: string): Promise<readonly ChargeEntry[]> {
    const settled = await this.entries.find(scope, { where: { collectionId, kind: 'settled-by-collection' } });
    const owedBack = await tenantQuery(scope, this.entries, 'entry')
      .innerJoin(
        CarrierCollectionOrderEntity,
        'covered',
        'covered.businessId = entry.businessId AND covered.id = entry.coverageId',
      )
      .andWhere(`entry.kind = 'payout-owed-back' AND covered.collectionId = :collectionId`, { collectionId })
      .getMany();
    const corrections = await this.entries.find(scope, {
      where: { aboutEntryId: Any(owedBack.map(({ id }) => id)), kind: 'payout-owed-back-correction' },
    });
    return [...settled, ...owedBack, ...corrections].map(entryOf);
  }

  async find(scope: TenantScope, carrierAccountId: string, id: string): Promise<ChargeEntry | null> {
    const row = await this.entries.findOne(scope, { id, carrierAccountId });
    return row === null ? null : entryOf(row);
  }

  async ofDueEntry(scope: TenantScope, dueEntryId: string): Promise<ChargeEntry | null> {
    const row = await this.entries.findOne(scope, { dueEntryId });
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

  private summed(scope: TenantScope, carrierAccountId: string): SelectQueryBuilder<CarrierChargeEntryEntity> {
    return tenantQuery(scope, this.entries, 'entry')
      .select('COALESCE(SUM(entry.amount), 0)', 'open')
      .addSelect('COUNT(*)', 'entryCount')
      .andWhere('entry.carrierAccountId = :carrierAccountId', { carrierAccountId });
  }
}

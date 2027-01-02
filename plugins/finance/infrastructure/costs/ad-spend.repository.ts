import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope, WalletCurrency } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { NewAdSpend } from '../../domain/costs/ad-spend';
import { standingAmountOf } from '../../domain/costs/correction';
import { AdSpendNotFoundError } from '../../domain/costs/cost-errors';
import type { PageWindow } from '../../domain/page';
import type { AdSpends, ListedAdSpend } from '../../domain/ports/ad-spends.port';
import type { BookedAmounts, NewCorrection, StandingAmount } from '../../domain/ports/booked-amounts.port';
import type { BookedDays, ByWhom } from '../../domain/ports/expenses.port';
import { AdSpendEntity } from './ad-spend.entity';
import { correctionOfRow, correctionsByBooked } from './correction-rows';
import { dayPositionOf, latestDayFirst, withinDays } from './latest-day-first';
import { valueOnDaySql } from './value-on-day.sql';

const SOURCE = 'manual';
const DAY = 'spend.spentOn';
const RATE_SQL = valueOnDaySql({
  ...{
    table: 'exchange_rate',
    businessIdSql: 'spend."businessId"',
    ownerSql: 'spend."currency"',
    daySql: 'spend."spentOn"',
  },
});

const spendOf = (row: AdSpendEntity): NewAdSpend => ({
  ...{ platform: row.platform, currency: row.currency, amount: Number(row.amount), spentOn: row.spentOn },
  ...{ storeId: row.storeId, productId: row.productId, adId: row.adId, walletId: row.walletId, note: row.note },
});

@Injectable()
export class AdSpendRepository implements AdSpends, BookedAmounts {
  readonly kind = 'ad-spend';
  readonly ledgerType = 'ad-spend-correction';
  readonly change = 'ad-spend-corrected';
  private readonly spends: TenantRepository<AdSpendEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.spends = repositories.for(AdSpendEntity);
  }

  insert(tx: TenantScope, spend: NewAdSpend & ByWhom): Promise<string> {
    return this.append(tx, spend);
  }

  async lockStanding(tx: TenantScope, id: string): Promise<StandingAmount> {
    const { amount, walletId, currency, storeId } = await this.locked(tx, id);
    const corrections = (await this.spends.find(tx, { where: { aboutId: id } })).map(correctionOfRow);
    return { id, standing: standingAmountOf(Number(amount), corrections), walletId, currency, storeId };
  }

  async appendCorrection(tx: TenantScope, aboutId: string, correction: NewCorrection): Promise<string> {
    return this.append(tx, { ...spendOf(await this.locked(tx, aboutId)), ...correction }, aboutId);
  }

  async isAnyIn(scope: TenantScope, currency: WalletCurrency): Promise<boolean> {
    return (await this.spends.count(scope, { currency })) > 0;
  }

  async latestFirst(scope: TenantScope, days: BookedDays, window: PageWindow): Promise<readonly ListedAdSpend[]> {
    const listed = tenantQuery(scope, this.spends, 'spend')
      .addSelect(RATE_SQL, 'dzdPer100')
      .andWhere('spend.aboutId IS NULL');
    const { entities, raw } = await latestDayFirst(withinDays(listed, DAY, days), DAY, window).getRawAndEntities<{
      readonly dzdPer100: number | null;
    }>();
    const correctionsOf = correctionsByBooked(
      await this.spends.find(scope, {
        where: { aboutId: In(entities.map(({ id }) => id)) },
        order: { createdAt: 'ASC', id: 'ASC' },
      }),
      ({ aboutId }) => aboutId,
    );
    return entities.map((row, index) => ({
      ...{ ...spendOf(row), ...dayPositionOf(row.spentOn), id: row.id },
      actorId: row.actorId === null ? null : String(row.actorId),
      dzdPer100: raw[index]?.dzdPer100 ?? null,
      corrections: correctionsOf(row.id),
    }));
  }

  private async append(
    tx: TenantScope,
    { amount, ...spend }: NewAdSpend & ByWhom,
    aboutId: string | null = null,
  ): Promise<string> {
    const id = this.ids.next();
    const recorded = { ...spend, id, aboutId, source: SOURCE, createdAt: new Date() } as const;
    await this.spends.insert(tx, { ...recorded, amount: String(amount) });
    return id;
  }

  private async locked(tx: TenantScope, id: string): Promise<AdSpendEntity> {
    const spend = await tenantQuery(tx, this.spends, 'spend')
      .andWhere('spend.id = :id AND spend.aboutId IS NULL', { id })
      .setLock('pessimistic_write')
      .getOne();
    if (spend === null) throw new AdSpendNotFoundError();
    return spend;
  }
}

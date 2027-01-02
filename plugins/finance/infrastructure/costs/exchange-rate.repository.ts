import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope, WalletCurrency } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { LessThanOrEqual } from 'typeorm';
import type { PageWindow } from '../../domain/page';
import type { ExchangeRates, ListedExchangeRate, NewExchangeRate } from '../../domain/ports/exchange-rates.port';
import type { ByWhom } from '../../domain/ports/expenses.port';
import { ExchangeRateEntity } from './exchange-rate.entity';
import { dayPositionOf, latestDayFirst } from './latest-day-first';

@Injectable()
export class ExchangeRateRepository implements ExchangeRates {
  private readonly rates: TenantRepository<ExchangeRateEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rates = repositories.for(ExchangeRateEntity);
  }

  async insert(tx: TenantScope, rate: NewExchangeRate & ByWhom): Promise<string> {
    const id = this.ids.next();
    await this.rates.insert(tx, { ...rate, id, createdAt: new Date() });
    return id;
  }

  async isKnownOn(scope: TenantScope, currency: WalletCurrency, day: string): Promise<boolean> {
    return (await this.rates.count(scope, { currency, validFrom: LessThanOrEqual(day) })) > 0;
  }

  async isAnyOf(scope: TenantScope, currency: WalletCurrency): Promise<boolean> {
    return (await this.rates.count(scope, { currency })) > 0;
  }

  async latestFirst(scope: TenantScope, window: PageWindow): Promise<readonly ListedExchangeRate[]> {
    const rows = await latestDayFirst(tenantQuery(scope, this.rates, 'rate'), 'rate.validFrom', window).getMany();
    return rows.map(({ id, currency, dzdPer100, validFrom, actorId, createdAt }) => ({
      ...{ id, currency, dzdPer100, validFrom, createdAt, ...dayPositionOf(validFrom) },
      actorId: actorId === null ? null : String(actorId),
    }));
  }
}

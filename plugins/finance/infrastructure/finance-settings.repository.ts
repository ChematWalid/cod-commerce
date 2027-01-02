import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { FINANCE_DEFAULTS, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { FinanceSettingsMissingError } from '../domain/errors';
import type { FinanceSettings } from '../domain/ports/finance-settings.port';
import { FinanceSettingsEntity } from './finance-settings.entity';

@Injectable()
export class FinanceSettingsRepository implements FinanceSettings {
  private readonly settings: TenantRepository<FinanceSettingsEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.settings = repositories.for(FinanceSettingsEntity);
  }

  async returnFee(scope: TenantScope): Promise<number> {
    return (await this.settings.findOne(scope, {}))?.returnFee ?? FINANCE_DEFAULTS.returnFee;
  }

  async saveReturnFee(tx: TenantScope, returnFee: number): Promise<string> {
    const saved = { returnFee, updatedAt: new Date() };
    await this.settings.insertAbsent(tx, [{ id: this.ids.next(), ...saved }]);
    await this.settings.update(tx, {}, saved);
    const row = await this.settings.findOne(tx, {});
    if (row === null) throw new FinanceSettingsMissingError();
    return row.id;
  }

  async forgetNoFixedCosts(tx: TenantScope): Promise<void> {
    await this.settings.update(tx, { hasNoFixedCosts: true }, { hasNoFixedCosts: false, updatedAt: new Date() });
  }
}

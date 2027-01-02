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

  saveReturnFee(tx: TenantScope, returnFee: number): Promise<string> {
    return this.save(tx, { returnFee });
  }

  async hasNoFixedCosts(scope: TenantScope): Promise<boolean> {
    return (await this.settings.findOne(scope, {}))?.hasNoFixedCosts ?? false;
  }

  saveNoFixedCosts(tx: TenantScope, hasNoFixedCosts: boolean): Promise<string> {
    return this.save(tx, { hasNoFixedCosts });
  }

  async forgetNoFixedCosts(tx: TenantScope): Promise<void> {
    await this.settings.update(tx, { hasNoFixedCosts: true }, { hasNoFixedCosts: false, updatedAt: new Date() });
  }

  private async save(
    tx: TenantScope,
    change: Partial<Pick<FinanceSettingsEntity, 'returnFee' | 'hasNoFixedCosts'>>,
  ): Promise<string> {
    const saved = { ...change, updatedAt: new Date() };
    await this.settings.insertAbsent(tx, [{ id: this.ids.next(), ...FINANCE_DEFAULTS, ...saved }]);
    await this.settings.update(tx, {}, saved);
    const row = await this.settings.findOne(tx, {});
    if (row === null) throw new FinanceSettingsMissingError();
    return row.id;
  }
}

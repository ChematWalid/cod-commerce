import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { SpamSettingsInput, StoreId, TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { SpamSettingsStore } from '../application/ports/spam-lists.port';
import { SpamSettingsEntity } from './spam-settings.entity';
import { isUniqueViolation } from './unique-violation';

/**
 * {@link SpamSettingsStore} over `spam_settings` through `TenantRepository` (ADR 0002): one row per store of one
 * business. A save updates the row, or inserts it; when a concurrent save inserted it first, it updates that one.
 */
@Injectable()
export class TypeOrmSpamSettings implements SpamSettingsStore {
  private readonly settings: TenantRepository<SpamSettingsEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.settings = repositories.for(SpamSettingsEntity);
  }

  async find(scope: TenantScope, storeId: StoreId): Promise<SpamSettingsInput | null> {
    const row = await this.settings.findOne(scope, { storeId });
    if (row === null) return null;
    const { level, summaryEnabled, summaryTime, timezone } = row;
    return { level, summaryEnabled, summaryTime, timezone };
  }

  async save(scope: TenantScope, storeId: StoreId, input: SpamSettingsInput): Promise<void> {
    if ((await this.settings.update(scope, { storeId }, input)) > 0) return;
    try {
      await this.settings.insert(scope, { ...input, id: this.ids.next(), storeId, lastSummaryOn: null });
    } catch (error: unknown) {
      if (!isUniqueViolation(error)) throw error;
      await this.settings.update(scope, { storeId }, input);
    }
  }
}

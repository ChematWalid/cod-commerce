import {
  requestContextOf,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { SpamSettingsInput, StoreId, TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import type { SpamSettingsStore } from '../application/ports/spam-lists.port';
import { SpamSettingsEntity } from './spam-settings.entity';

/**
 * The raw statement of this file (a `RAW_DATA_ACCESS_FILES` entry), bound to the scope's business: one upsert on the
 * store's unique row. A losing insert would abort the caller's transaction; this one waits for the winner and updates
 * it. `lastSummaryOn` is not in the update list, so a save never resets the summary's day.
 */
const SAVE_SQL =
  'INSERT INTO "spam_settings" ("id", "businessId", "storeId", "level", "summaryEnabled", "summaryTime", "timezone", ' +
  '"lastSummaryOn") VALUES ($1, $2, $3, $4, $5, $6, $7, NULL) ' +
  'ON CONFLICT ("businessId", "storeId") DO UPDATE SET "level" = EXCLUDED."level", ' +
  '"summaryEnabled" = EXCLUDED."summaryEnabled", "summaryTime" = EXCLUDED."summaryTime", ' +
  '"timezone" = EXCLUDED."timezone"';

/**
 * {@link SpamSettingsStore} over `spam_settings`: reads through `TenantRepository` (ADR 0002), saves as one upsert on
 * the store's row (one row per store of one business).
 */
@Injectable()
export class TypeOrmSpamSettings implements SpamSettingsStore {
  private readonly settings: TenantRepository<SpamSettingsEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly connection: TransactionalConnection,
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
    const { level, summaryEnabled, summaryTime, timezone } = input;
    await this.connection
      .getRepository(requestContextOf(scope), SpamSettingsEntity)
      .query(SAVE_SQL, [this.ids.next(), scope.businessId, storeId, level, summaryEnabled, summaryTime, timezone]);
  }
}

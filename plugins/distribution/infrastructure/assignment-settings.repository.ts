import {
  requestContextOf,
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import {
  type AssignmentSettings,
  assignmentSettingsSchema,
  DISTRIBUTION_DEFAULTS,
  type TenantScope,
} from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { TransactionalConnection } from '@vendure/core';
import { AssignmentSettingsInvalidError } from '../domain/errors';
import type { SavedSettings } from '../domain/ports/settings-store.port';
import { AssignmentSettingsEntity } from './assignment-settings.entity';

/**
 * The raw statements of this file (a `RAW_DATA_ACCESS_FILES` entry), bound to the scope's business: one upsert on the
 * business's unique row. `TenantRepository.insert` cannot say `ON CONFLICT`, and an insert losing the race for a
 * business's first row would abort the caller's transaction (a pick's); this one waits for the winner and updates it.
 */
const UPSERT_SQL =
  'INSERT INTO "assignment_settings" ("id", "businessId", "storeId", "mode", "reclaimMinutes", "maxHops", ' +
  '"workingHours", "turnPointer", "updatedAt") VALUES ($1, $2, NULL, $3, $4, $5, $6::jsonb, $7, $8) ' +
  'ON CONFLICT ("businessId") DO UPDATE SET ';
/** A settings save keeps the pointer (m9). */
const SAVE_SETTINGS_SQL =
  UPSERT_SQL +
  '"updatedAt" = EXCLUDED."updatedAt", "mode" = EXCLUDED."mode", "reclaimMinutes" = EXCLUDED."reclaimMinutes", "maxHops" = EXCLUDED."maxHops", ' +
  '"workingHours" = EXCLUDED."workingHours"';
/** A pointer save keeps the settings, and when they were saved. */
const SAVE_POINTER_SQL = `${UPSERT_SQL}"turnPointer" = EXCLUDED."turnPointer"`;

/**
 * The `assignment_settings` row of one business: reads through `TenantRepository` (ADR 0002), saves as one upsert.
 * Only {@link savePointer} writes the pointer (m9).
 */
@Injectable()
export class AssignmentSettingsRepository {
  private readonly rows: TenantRepository<AssignmentSettingsEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly connection: TransactionalConnection,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rows = repositories.for(AssignmentSettingsEntity);
  }

  /**
   * The business's settings, or null when it saved none. A stored row the schema refuses is never guessed.
   *
   * @throws {AssignmentSettingsInvalidError} when the stored row no longer parses.
   */
  async find(scope: TenantScope): Promise<SavedSettings | null> {
    const row = await this.rows.findOne(scope, {});
    if (row === null) return null;
    const { mode, reclaimMinutes, maxHops, workingHours, turnPointer } = row;
    const settings = assignmentSettingsSchema.safeParse({ mode, reclaimMinutes, maxHops, workingHours });
    if (!settings.success) throw new AssignmentSettingsInvalidError();
    return { settings: settings.data, turnPointer, updatedAt: row.updatedAt.toISOString() };
  }

  /** Saves the business's settings and keeps its pointer; answers when it did. */
  async save(scope: TenantScope, settings: AssignmentSettings): Promise<string> {
    return this.upsert(SAVE_SETTINGS_SQL, scope, settings, null);
  }

  /** Saves the in-turn pointer; a business with no row gets the defaults beside it. */
  async savePointer(scope: TenantScope, administratorId: string | null): Promise<void> {
    await this.upsert(SAVE_POINTER_SQL, scope, DISTRIBUTION_DEFAULTS, administratorId);
  }

  private async upsert(
    sql: string,
    scope: TenantScope,
    { mode, reclaimMinutes, maxHops, workingHours }: AssignmentSettings,
    turnPointer: string | null,
  ): Promise<string> {
    const savedAt = new Date();
    await this.connection
      .getRepository(requestContextOf(scope), AssignmentSettingsEntity)
      .query(sql, [
        this.ids.next(),
        scope.businessId,
        mode,
        reclaimMinutes,
        maxHops,
        JSON.stringify(workingHours),
        turnPointer,
        savedAt,
      ]);
    return savedAt.toISOString();
  }
}

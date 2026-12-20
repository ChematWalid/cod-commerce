import {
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
import type { QueryDeepPartialEntity } from 'typeorm/query-builder/QueryPartialEntity';
import { AssignmentSettingsEntity } from './assignment-settings.entity';
import { isUniqueViolation } from './unique-violation';

/** A business's saved settings and the in-turn pointer the pick keeps beside them. */
export interface StoredAssignmentSettings {
  readonly settings: AssignmentSettings;
  /** The administrator who got the last in-turn order, or null. */
  readonly turnPointer: string | null;
}

const columnsOf = ({
  mode,
  reclaimMinutes,
  maxHops,
  workingHours,
}: AssignmentSettings): QueryDeepPartialEntity<AssignmentSettingsEntity> => ({
  mode,
  reclaimMinutes,
  maxHops,
  workingHours,
  updatedAt: new Date(),
});

/**
 * The `assignment_settings` row of one business through `TenantRepository` (ADR 0002). A save updates the row or
 * inserts it; when a concurrent save inserted it first, it updates that one. Only {@link savePointer} writes the
 * pointer (m9).
 */
@Injectable()
export class AssignmentSettingsRepository {
  private readonly rows: TenantRepository<AssignmentSettingsEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rows = repositories.for(AssignmentSettingsEntity);
  }

  /** The business's settings, or null when it saved none. A stored row the schema refuses throws: it is never guessed. */
  async find(scope: TenantScope): Promise<StoredAssignmentSettings | null> {
    const row = await this.rows.findOne(scope, {});
    if (row === null) return null;
    const { mode, reclaimMinutes, maxHops, workingHours, turnPointer } = row;
    return { settings: assignmentSettingsSchema.parse({ mode, reclaimMinutes, maxHops, workingHours }), turnPointer };
  }

  /** Saves the business's settings and keeps its pointer. */
  async save(scope: TenantScope, settings: AssignmentSettings): Promise<void> {
    await this.upsert(scope, columnsOf(settings), () => ({ ...columnsOf(settings), turnPointer: null }));
  }

  /** Saves the in-turn pointer; a business with no row gets the defaults beside it. */
  async savePointer(scope: TenantScope, administratorId: string | null): Promise<void> {
    const patch = { turnPointer: administratorId, updatedAt: new Date() };
    await this.upsert(scope, patch, () => ({ ...columnsOf(DISTRIBUTION_DEFAULTS), ...patch }));
  }

  private async upsert(
    scope: TenantScope,
    patch: QueryDeepPartialEntity<AssignmentSettingsEntity>,
    insert: () => QueryDeepPartialEntity<AssignmentSettingsEntity>,
  ): Promise<void> {
    if ((await this.rows.update(scope, {}, patch)) > 0) return;
    try {
      await this.rows.insert(scope, { ...insert(), id: this.ids.next(), storeId: null });
    } catch (error: unknown) {
      if (!isUniqueViolation(error)) throw error;
      await this.rows.update(scope, {}, patch);
    }
  }
}

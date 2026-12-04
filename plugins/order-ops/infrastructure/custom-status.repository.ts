import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type {
  CustomStatusPatch,
  CustomStatusRow,
  CustomStatusStore,
  NewCustomStatus,
} from '../domain/ports/custom-status-store.port';
import { NameTakenError } from '../domain/errors';
import { CustomStatusEntity } from './custom-status.entity';
import { onUniqueViolation } from './unique-violation';

const nameTaken = (): NameTakenError => new NameTakenError();

const toRow = ({ id, kind, name, description, color, isActive, baseState }: CustomStatusEntity): CustomStatusRow => ({
  id,
  kind,
  name,
  description,
  color,
  isActive,
  baseState,
});

/** {@link CustomStatusStore} on `TenantRepository` (ADR 0002): business-wide rows, `storeId` null. */
@Injectable()
export class TypeOrmCustomStatusStore implements CustomStatusStore {
  private readonly statuses: TenantRepository<CustomStatusEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.statuses = repositories.for(CustomStatusEntity);
  }

  async list(scope: TenantScope): Promise<readonly CustomStatusRow[]> {
    return (await this.statuses.find(scope, { order: { id: 'ASC' } })).map(toRow);
  }

  async find(scope: TenantScope, id: string): Promise<CustomStatusRow | null> {
    const row = await this.statuses.findOne(scope, { id });
    return row === null ? null : toRow(row);
  }

  async insert(scope: TenantScope, status: NewCustomStatus): Promise<string> {
    const id = this.ids.next();
    await onUniqueViolation(this.statuses.insert(scope, { ...status, id, storeId: null }), nameTaken);
    return id;
  }

  async update(scope: TenantScope, id: string, patch: CustomStatusPatch): Promise<boolean> {
    return (await onUniqueViolation(this.statuses.update(scope, { id }, patch), nameTaken)) > 0;
  }
}

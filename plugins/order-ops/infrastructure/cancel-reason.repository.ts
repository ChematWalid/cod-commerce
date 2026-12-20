import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type {
  CancelReasonPatch,
  CancelReasonRow,
  CancelReasonStore,
  NewCancelReason,
} from '../domain/ports/cancel-reason-store.port';
import { NameTakenError } from '../domain/errors';
import { CancelReasonEntity } from './cancel-reason.entity';
import { onUniqueViolation } from './unique-violation';

const nameTaken = (): NameTakenError => new NameTakenError();

const toRow = ({ id, name, color, askForNote, archived, sortOrder }: CancelReasonEntity): CancelReasonRow => ({
  id,
  name,
  color,
  askForNote,
  archived,
  sortOrder,
});

/** {@link CancelReasonStore} on `TenantRepository` (ADR 0002): business-wide rows, `storeId` null. */
@Injectable()
export class TypeOrmCancelReasonStore implements CancelReasonStore {
  private readonly reasons: TenantRepository<CancelReasonEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.reasons = repositories.for(CancelReasonEntity);
  }

  async list(scope: TenantScope): Promise<readonly CancelReasonRow[]> {
    return (await this.reasons.find(scope, { order: { sortOrder: 'ASC', id: 'ASC' } })).map(toRow);
  }

  async find(scope: TenantScope, id: string): Promise<CancelReasonRow | null> {
    const row = await this.reasons.findOne(scope, { id });
    return row === null ? null : toRow(row);
  }

  async insert(scope: TenantScope, reason: NewCancelReason): Promise<string> {
    const id = this.ids.next();
    await onUniqueViolation(this.reasons.insert(scope, { ...reason, id, archived: false, storeId: null }), nameTaken);
    return id;
  }

  async update(scope: TenantScope, id: string, patch: CancelReasonPatch): Promise<boolean> {
    return (await onUniqueViolation(this.reasons.update(scope, { id }, patch), nameTaken)) > 0;
  }
}

import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import { isSnowflake, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import type { NewParcelAction, ParcelActionPatch, ParcelActionRecord } from '../domain/parcel-action';
import type { ActionHold, ParcelActionStore } from '../domain/ports/parcel-action.port';
import { ParcelActionEntity } from './parcel-action.entity';

/** A check of the table keeps `storeId` set, which the tenant base cannot say. */
const recordOf = (row: ParcelActionEntity): ParcelActionRecord => row as ParcelActionEntity & { storeId: string };

/** The business's `parcel_action` rows through `TenantRepository` (ADR 0002). */
@Injectable()
export class ParcelActionRepository implements ParcelActionStore {
  private readonly actions: TenantRepository<ParcelActionEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.actions = repositories.for(ParcelActionEntity);
  }

  newId(): string {
    return this.ids.next();
  }

  async insertAbsent(scope: TenantScope, actions: readonly NewParcelAction[]): Promise<void> {
    const opened = { status: 'open', createdAt: new Date() } as const;
    await this.actions.insertAbsent(
      scope,
      actions.map((action) => ({ ...action, ...opened })),
    );
  }

  async ofBatch(scope: TenantScope, batchId: string): Promise<readonly ParcelActionRecord[]> {
    if (!isSnowflake(batchId)) return [];
    return (await this.actions.find(scope, { where: { batchId }, order: { id: 'ASC' } })).map(recordOf);
  }

  async openOf(scope: TenantScope, parcelIds: readonly string[]): Promise<readonly ParcelActionRecord[]> {
    if (parcelIds.length === 0) return [];
    const where = { parcelId: In([...parcelIds]), status: 'open' } as const;
    return (await this.actions.find(scope, { where, order: { id: 'ASC' } })).map(recordOf);
  }

  async lockOpen(scope: TenantScope, groupId: string): Promise<readonly ParcelActionRecord[]> {
    const rows = await tenantQuery(scope, this.actions, 'action')
      .andWhere(`action.groupId = :groupId AND action.status = 'open'`, { groupId })
      .orderBy('action.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
    return rows.map(recordOf);
  }

  updateHeld(
    scope: TenantScope,
    { groupId, lease }: ActionHold,
    patch: ParcelActionPatch,
    id?: string,
  ): Promise<number> {
    const held = { groupId, status: 'open', claimedUntil: lease ?? IsNull() } as const;
    return this.actions.update(scope, id === undefined ? held : { ...held, id }, patch);
  }

  /** Deletes those of `ids` that are over; answers how many. */
  deleteSettled(scope: TenantScope, ids: readonly string[]): Promise<number> {
    return this.actions.delete(scope, { id: In([...ids]), status: Not('open' as const) });
  }

  /** Moves the next attempt of a job's waiting actions, unless a run took or moved them since `from` was read. */
  async postpone(scope: TenantScope, groupId: string, { from, to }: { from: Date | null; to: Date }): Promise<void> {
    await this.actions.update(
      scope,
      { groupId, status: 'open', nextAttemptAt: from ?? IsNull() },
      { nextAttemptAt: to },
    );
  }
}

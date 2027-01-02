import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, IsNull, Not } from 'typeorm';
import type { ParcelHistory, ParcelHistoryRow, TrackedParcel } from '../domain/ports/apply-parcel-event.port';
import type { HeardOfParcel, HeardRow, HeardWord } from '../domain/ports/parcel-ends.port';
import { ParcelEventKeyEntity } from './parcel-event-key.entity';
import { ParcelEventEntity } from './parcel-event.entity';

/** A parcel's history and the keys already applied, through `TenantRepository` (ADR 0002). */
@Injectable()
export class ParcelHistoryRepository implements ParcelHistory, HeardOfParcel {
  private readonly events: TenantRepository<ParcelEventEntity>;
  private readonly keys: TenantRepository<ParcelEventKeyEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.events = repositories.for(ParcelEventEntity);
    this.keys = repositories.for(ParcelEventKeyEntity);
  }

  async claim(scope: TenantScope, { id, storeId }: TrackedParcel, eventKey: string): Promise<boolean> {
    // Read then insert is safe: the parcel's row lock serialises its events.
    if ((await this.keys.count(scope, { parcelId: id, eventKey })) > 0) return false;
    await this.keys.insert(scope, { parcelId: id, eventKey, storeId, receivedAt: new Date() });
    return true;
  }

  /** Every row of the parcel, oldest first. */
  async of(scope: TenantScope, parcelId: string): Promise<ParcelHistoryRow[]> {
    const rows = await this.events.find(scope, { where: { parcelId }, order: { occurredAt: 'ASC', id: 'ASC' } });
    // The entity's columns are the row's fields; `storeId` is set on every insert.
    return rows as ParcelHistoryRow[];
  }

  async inOrderHeard(scope: TenantScope, parcelId: string): Promise<HeardRow[]> {
    const rows = await this.events.find(scope, { where: { parcelId }, order: { recordedAt: 'ASC', id: 'ASC' } });
    return rows as HeardRow[];
  }

  wordsOf(scope: TenantScope, parcelIds: readonly string[]): Promise<HeardWord[]> {
    const where = { parcelId: In([...parcelIds]), source: 'carrier', rawStatus: Not(IsNull()) } as const;
    return this.events.find(scope, { where });
  }

  async lastSaidAt(scope: TenantScope, parcelId: string): Promise<Date | null> {
    const [row] = await this.events.find(scope, {
      where: { parcelId, source: 'carrier', kind: 'status' },
      order: { occurredAt: 'DESC' },
      take: 1,
    });
    return row?.occurredAt ?? null;
  }

  async append(scope: TenantScope, row: ParcelHistoryRow): Promise<Date> {
    const recordedAt = new Date();
    await this.events.insert(scope, { ...row, id: this.ids.next(), recordedAt });
    return recordedAt;
  }
}

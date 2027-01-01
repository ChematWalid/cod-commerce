import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { NewEndCorrection, NewParcelEnd, ParcelEnds, RecordedCorrection } from '../domain/ports/parcel-ends.port';
import { ParcelEndCorrectionEntity } from './parcel-end-correction.entity';
import { ParcelEndEntity } from './parcel-end.entity';

@Injectable()
export class ParcelEndRepository implements ParcelEnds {
  private readonly ends: TenantRepository<ParcelEndEntity>;
  private readonly corrections: TenantRepository<ParcelEndCorrectionEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.ends = repositories.for(ParcelEndEntity);
    this.corrections = repositories.for(ParcelEndCorrectionEntity);
  }

  async record(scope: TenantScope, end: NewParcelEnd): Promise<string> {
    const id = this.ids.next();
    const followed = new Set(
      (await this.endsOf(scope, end.parcelId)).map(({ afterCorrectionId }) => afterCorrectionId),
    );
    const open = (await this.madeTo(scope, end.parcelId)).find((correction) => !followed.has(correction.id));
    await this.ends.insert(scope, { ...end, id, afterCorrectionId: open?.id ?? null });
    return id;
  }

  async presentOf(scope: TenantScope, parcelId: string): Promise<ParcelEndEntity | null> {
    const corrected = new Set((await this.madeTo(scope, parcelId)).map(({ endId }) => endId));
    return (await this.endsOf(scope, parcelId)).find(({ id }) => !corrected.has(id)) ?? null;
  }

  async correct(scope: TenantScope, correction: NewEndCorrection): Promise<void> {
    await this.corrections.insert(scope, { ...correction, id: this.ids.next() });
  }

  async correctionsOf(scope: TenantScope, parcelId: string): Promise<readonly RecordedCorrection[]> {
    const ends = new Map((await this.endsOf(scope, parcelId)).map(({ id, end }) => [id, end]));
    return (await this.madeTo(scope, parcelId)).flatMap(({ id, endId, to, source, actorId, note, correctedAt }) => {
      const from = ends.get(endId);
      return from === undefined ? [] : [{ id, endId, from, to, source, actorId, note, correctedAt }];
    });
  }

  async memberOverruledCarrier(scope: TenantScope, parcelId: string): Promise<boolean> {
    const told = (await this.endsOf(scope, parcelId)).filter(({ source }) => source === 'carrier');
    const byMember = (await this.madeTo(scope, parcelId)).filter(({ source }) => source === 'staff');
    return byMember.some(({ endId }) => told.some(({ id }) => id === endId));
  }

  async correctedWithWord(scope: TenantScope, parcelId: string, rawStatus: string): Promise<{ endedAt: Date } | null> {
    const corrected = new Set((await this.madeTo(scope, parcelId)).map(({ endId }) => endId));
    const told = (await this.endsOf(scope, parcelId)).filter((end) => end.rawStatus === rawStatus);
    return told.findLast(({ id }) => corrected.has(id)) ?? null;
  }

  async lastCorrectedAt(scope: TenantScope, parcelIds: readonly string[]): Promise<ReadonlyMap<string, Date>> {
    const made = await this.corrections.find(scope, { where: { parcelId: In([...parcelIds]) }, order: { id: 'ASC' } });
    return new Map(made.map(({ parcelId, correctedAt }) => [parcelId, correctedAt]));
  }

  private endsOf(scope: TenantScope, parcelId: string): Promise<ParcelEndEntity[]> {
    return this.ends.find(scope, { where: { parcelId }, order: { id: 'ASC' } });
  }

  private madeTo(scope: TenantScope, parcelId: string): Promise<ParcelEndCorrectionEntity[]> {
    return this.corrections.find(scope, { where: { parcelId }, order: { id: 'ASC' } });
  }
}

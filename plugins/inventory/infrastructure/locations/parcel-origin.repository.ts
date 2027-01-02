import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
  tenantQuery,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { type FindOptionsWhere, In } from 'typeorm';
import type { ParcelOut } from '../../domain/locations/parcel-out';
import type { OutsByParcel, ParcelOrigins, RememberedOrigin } from '../../domain/ports/placed-moves.port';
import { ParcelOriginEntity } from './parcel-origin.entity';

const outsByParcel = (rows: readonly ParcelOriginEntity[]): OutsByParcel =>
  new Map(rows.map(({ parcelId, outs }) => [parcelId, outs ?? []]));

@Injectable()
export class ParcelOriginRepository implements ParcelOrigins {
  private readonly origins: TenantRepository<ParcelOriginEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.origins = repositories.for(ParcelOriginEntity);
  }

  async insert(scope: TenantScope, { originId: locationId, ...parcel }: RememberedOrigin): Promise<void> {
    const { parcelId, codOrderId, storeId } = parcel;
    await this.origins.insert(scope, { id: this.ids.next(), parcelId, codOrderId, storeId, locationId });
  }

  async of(scope: TenantScope, parcelId: string): Promise<string | null> {
    return (await this.origins.findOne(scope, { parcelId }))?.locationId ?? null;
  }

  async outsOf(scope: TenantScope, parcelIds: readonly string[]): Promise<OutsByParcel> {
    return outsByParcel(await this.origins.find(scope, { where: { parcelId: In([...parcelIds]) } }));
  }

  lockedOutsOf(scope: TenantScope, parcelIds: readonly string[]): Promise<OutsByParcel> {
    return this.lockedOuts(scope, { parcelId: In([...parcelIds]) });
  }

  lockedOutsOfOrders(scope: TenantScope, codOrderIds: readonly string[]): Promise<OutsByParcel> {
    return this.lockedOuts(scope, { codOrderId: In([...codOrderIds]) });
  }

  private async lockedOuts(scope: TenantScope, which: FindOptionsWhere<ParcelOriginEntity>): Promise<OutsByParcel> {
    const rows = await tenantQuery(scope, this.origins, 'origin')
      .andWhere(which)
      .orderBy('origin.id', 'ASC')
      .setLock('pessimistic_write')
      .getMany();
    return outsByParcel(rows);
  }

  async setOuts(scope: TenantScope, parcelId: string, outs: readonly ParcelOut[]): Promise<void> {
    await this.origins.update(scope, { parcelId }, { outs });
  }
}

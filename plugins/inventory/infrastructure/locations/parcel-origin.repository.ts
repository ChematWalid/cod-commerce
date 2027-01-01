import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { ParcelOut } from '../../domain/locations/found-units';
import type { ParcelOrigins, RememberedOrigin } from '../../domain/ports/placed-moves.port';
import { ParcelOriginEntity } from './parcel-origin.entity';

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

  async outsOf(scope: TenantScope, parcelIds: readonly string[]): Promise<ReadonlyMap<string, readonly ParcelOut[]>> {
    const rows = await this.origins.find(scope, { where: { parcelId: In([...parcelIds]) } });
    return new Map(rows.map(({ parcelId, outs }) => [parcelId, outs ?? []]));
  }

  async setOuts(scope: TenantScope, parcelId: string, outs: readonly ParcelOut[]): Promise<void> {
    await this.origins.update(scope, { parcelId }, { outs });
  }
}

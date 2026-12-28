import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import type { NewParcelEnd, ParcelEnds } from '../domain/ports/parcel-ends.port';
import { ParcelEndEntity } from './parcel-end.entity';

@Injectable()
export class ParcelEndRepository implements ParcelEnds {
  private readonly ends: TenantRepository<ParcelEndEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.ends = repositories.for(ParcelEndEntity);
  }

  async record(scope: TenantScope, end: NewParcelEnd): Promise<string> {
    const id = this.ids.next();
    await this.ends.insert(scope, { ...end, id });
    return id;
  }

  presentOf(scope: TenantScope, parcelId: string): Promise<ParcelEndEntity | null> {
    return this.ends.findOne(scope, { parcelId });
  }
}

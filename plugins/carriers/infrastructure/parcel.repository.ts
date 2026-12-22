import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { isSnowflake, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { ParcelEntity } from './parcel.entity';

/** What a dispatch sets when it opens a parcel. */
export type NewParcel = Pick<
  ParcelEntity,
  'codOrderId' | 'orderId' | 'carrierAccountId' | 'batchId' | 'reference' | 'openingAllowed'
> & { readonly storeId: string };

/** The business's `parcel` rows through `TenantRepository` (ADR 0002). */
@Injectable()
export class ParcelRepository {
  private readonly parcels: TenantRepository<ParcelEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.parcels = repositories.for(ParcelEntity);
  }

  /** Adds a `dispatching` parcel and returns its id; the database refuses a second live one of the order (D5109). */
  async insert(scope: TenantScope, parcel: NewParcel): Promise<string> {
    const id = this.ids.next();
    const now = new Date();
    await this.parcels.insert(scope, { ...parcel, id, state: 'dispatching', createdAt: now, stateAt: now });
    return id;
  }

  /** The business's parcel, or null when it has none by that id. */
  async find(scope: TenantScope, id: string): Promise<ParcelEntity | null> {
    return isSnowflake(id) ? this.parcels.findOne(scope, { id }) : null;
  }
}

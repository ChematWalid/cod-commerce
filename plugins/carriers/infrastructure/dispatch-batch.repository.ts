import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { isSnowflake, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { DispatchBatchEntity } from './dispatch-batch.entity';

/** What a dispatch request records. */
export type NewDispatchBatch = Pick<
  DispatchBatchEntity,
  'id' | 'carrierAccountId' | 'requestedById' | 'preflightFailures' | 'parcelIds'
>;

/** The business's `dispatch_batch` rows through `TenantRepository` (ADR 0002). */
@Injectable()
export class DispatchBatchRepository {
  private readonly batches: TenantRepository<DispatchBatchEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.batches = repositories.for(DispatchBatchEntity);
  }

  /** A fresh id for a batch or one of its parcels, which name each other. */
  newId(): string {
    return this.ids.next();
  }

  async insert(scope: TenantScope, batch: NewDispatchBatch): Promise<void> {
    await this.batches.insert(scope, { ...batch, storeId: null, createdAt: new Date() });
  }

  /** The business's batch, or null when it has none by that id. */
  async find(scope: TenantScope, id: string): Promise<DispatchBatchEntity | null> {
    return isSnowflake(id) ? this.batches.findOne(scope, { id }) : null;
  }
}

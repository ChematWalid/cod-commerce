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
  'carrierAccountId' | 'requestedById' | 'preflightFailures' | 'parcelIds'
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

  /** Adds a batch and returns its id. */
  async insert(scope: TenantScope, batch: NewDispatchBatch): Promise<string> {
    const id = this.ids.next();
    await this.batches.insert(scope, { ...batch, id, storeId: null, createdAt: new Date() });
    return id;
  }

  /** The business's batch, or null when it has none by that id. */
  async find(scope: TenantScope, id: string): Promise<DispatchBatchEntity | null> {
    return isSnowflake(id) ? this.batches.findOne(scope, { id }) : null;
  }
}

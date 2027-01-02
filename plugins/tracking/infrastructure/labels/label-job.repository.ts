import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { ExportJobStatus, TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { LabelJob, LabelJobs, LabelRequester } from '../../domain/ports/label-jobs.port';
import { LabelJobEntity } from './label-job.entity';

const isOpen = () => In<ExportJobStatus>(['queued', 'running']);

/** {@link LabelJobs} on `parcel_label_job` through `TenantRepository` (ADR 0002). */
@Injectable()
export class LabelJobRepository implements LabelJobs {
  private readonly rows: TenantRepository<LabelJobEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.rows = repositories.for(LabelJobEntity);
  }

  countOpen(scope: TenantScope): Promise<number> {
    return this.rows.count(scope, { status: isOpen() });
  }

  async create(scope: TenantScope, orderIds: readonly string[], requester: LabelRequester): Promise<LabelJob> {
    const job = { id: this.ids.next(), status: 'queued', orderIds, errorCode: null } as const;
    const { userId: requestedByUserId, channelId: requestedChannelId } = requester;
    const at = new Date();
    await this.rows.insert(scope, { ...job, requestedByUserId, requestedChannelId, createdAt: at, updatedAt: at });
    return { ...job, requester };
  }

  async find(scope: TenantScope, id: string): Promise<LabelJob | null> {
    const row = await this.rows.findOne(scope, { id });
    if (row === null) return null;
    const { status, orderIds, errorCode, requestedByUserId: userId, requestedChannelId: channelId } = row;
    return { id, status, orderIds, errorCode, requester: { userId, channelId } };
  }

  async move(scope: TenantScope, id: string, to: Parameters<LabelJobs['move']>[2]): Promise<boolean> {
    return (await this.rows.update(scope, { id, status: isOpen() }, { ...to, updatedAt: new Date() })) > 0;
  }

  /** Deletes a job that is over. */
  async forget(scope: TenantScope, id: string): Promise<void> {
    await this.rows.delete(scope, { id, status: In<ExportJobStatus>(['done', 'failed']) });
  }

  /** Records that the job was handed to the queue again at `at`. */
  async touch(scope: TenantScope, id: string, at: Date): Promise<void> {
    await this.rows.update(scope, { id, status: isOpen() }, { updatedAt: at });
  }
}

import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { isSnowflake, type SpamBlockReason, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { LessThan } from 'typeorm';
import type { ListPage, SpamBlockStore } from '../application/ports/spam-blocks.port';
import type { BlockTarget, SpamBlockRow } from '../domain/spam-block';
import { SpamBlockEntity } from './spam-block.entity';

const rowOf = ({ id, kind, value, reason, createdAt }: SpamBlockEntity): SpamBlockRow => ({
  id,
  kind,
  value,
  reason,
  createdAt,
});

/** {@link SpamBlockStore} over `spam_block` through `TenantRepository` (ADR 0002): business-wide, `storeId` null. */
@Injectable()
export class TypeOrmSpamBlocks implements SpamBlockStore {
  private readonly blocks: TenantRepository<SpamBlockEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.blocks = repositories.for(SpamBlockEntity);
  }

  async find(scope: TenantScope, { kind, value }: BlockTarget): Promise<SpamBlockRow | null> {
    const row = await this.blocks.findOne(scope, { kind, value });
    return row === null ? null : rowOf(row);
  }

  async findById(scope: TenantScope, id: string): Promise<SpamBlockRow | null> {
    if (!isSnowflake(id)) return null;
    const row = await this.blocks.findOne(scope, { id });
    return row === null ? null : rowOf(row);
  }

  async insert(scope: TenantScope, block: BlockTarget & { readonly reason: SpamBlockReason }): Promise<SpamBlockRow> {
    const row = {
      id: this.ids.next(),
      kind: block.kind,
      value: block.value,
      reason: block.reason,
      createdAt: new Date(),
    };
    await this.blocks.insert(scope, { ...row, storeId: null });
    return row;
  }

  async delete(scope: TenantScope, id: string): Promise<boolean> {
    return (await this.blocks.delete(scope, { id })) === 1;
  }

  async list(scope: TenantScope, page: ListPage): Promise<SpamBlockRow[]> {
    if (page.afterId !== undefined && !isSnowflake(page.afterId)) return [];
    const rows = await this.blocks.find(scope, {
      where: page.afterId === undefined ? {} : { id: LessThan(page.afterId) },
      order: { id: 'DESC' },
      take: page.limit,
    });
    return rows.map(rowOf);
  }
}

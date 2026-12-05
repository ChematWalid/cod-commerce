import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, IsNull } from 'typeorm';
import type {
  NewOrderComment,
  OrderCommentKey,
  OrderCommentRow,
  OrderCommentStore,
} from '../domain/ports/order-comment-store.port';
import { OrderCommentEntity } from './order-comment.entity';

const toRow = ({ id, storeId, codOrderId, authorId, body, createdAt }: OrderCommentEntity): OrderCommentRow => ({
  id,
  storeId: String(storeId),
  codOrderId,
  authorId,
  body,
  createdAt,
});

/** {@link OrderCommentStore} on `TenantRepository` (ADR 0002). */
@Injectable()
export class TypeOrmOrderCommentStore implements OrderCommentStore {
  private readonly comments: TenantRepository<OrderCommentEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.comments = repositories.for(OrderCommentEntity);
  }

  async list(scope: TenantScope, storeIds: readonly string[], codOrderId: string): Promise<readonly OrderCommentRow[]> {
    if (storeIds.length === 0) return [];
    const rows = await this.comments.find(scope, {
      where: { codOrderId, storeId: In([...storeIds]), deletedAt: IsNull() },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return rows.map(toRow);
  }

  async countOf(scope: TenantScope, storeIds: readonly string[], codOrderId: string): Promise<number> {
    if (storeIds.length === 0) return 0;
    return this.comments.count(scope, { codOrderId, storeId: In([...storeIds]) });
  }

  async insert(scope: TenantScope, comment: NewOrderComment): Promise<string> {
    const id = this.ids.next();
    await this.comments.insert(scope, { ...comment, id, deletedAt: null });
    return id;
  }

  async softDelete(
    scope: TenantScope,
    storeIds: readonly string[],
    { codOrderId, id }: OrderCommentKey,
    at: Date,
  ): Promise<boolean> {
    if (storeIds.length === 0) return false;
    const where = { id, codOrderId, storeId: In([...storeIds]), deletedAt: IsNull() };
    return (await this.comments.update(scope, where, { deletedAt: at })) > 0;
  }
}

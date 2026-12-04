import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { IsNull } from 'typeorm';
import type { NewOrderComment, OrderCommentRow, OrderCommentStore } from '../domain/ports/order-comment-store.port';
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

  async list(scope: TenantScope, codOrderId: string): Promise<readonly OrderCommentRow[]> {
    const rows = await this.comments.find(scope, {
      where: { codOrderId, deletedAt: IsNull() },
      order: { createdAt: 'ASC', id: 'ASC' },
    });
    return rows.map(toRow);
  }

  async insert(scope: TenantScope, comment: NewOrderComment): Promise<string> {
    const id = this.ids.next();
    await this.comments.insert(scope, { ...comment, id, deletedAt: null });
    return id;
  }

  async softDelete(scope: TenantScope, codOrderId: string, id: string, at: Date): Promise<boolean> {
    return (await this.comments.update(scope, { id, codOrderId, deletedAt: IsNull() }, { deletedAt: at })) > 0;
  }
}

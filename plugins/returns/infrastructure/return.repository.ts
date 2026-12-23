import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import type { ReturnState, TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { NewReturn, ReturnRecord, ReturnsStore } from '../domain/ports/returns-store.port';
import { ReturnRecordItemEntity } from './return-record-item.entity';
import { ReturnRecordEntity } from './return-record.entity';

/** The business's returns through `TenantRepository` (ADR 0002). */
@Injectable()
export class ReturnRepository implements ReturnsStore {
  private readonly records: TenantRepository<ReturnRecordEntity>;
  private readonly items: TenantRepository<ReturnRecordItemEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.records = repositories.for(ReturnRecordEntity);
    this.items = repositories.for(ReturnRecordItemEntity);
  }

  async find(scope: TenantScope, id: string): Promise<ReturnRecord | null> {
    const row = await this.records.findOne(scope, { id });
    return row === null ? null : ((await this.withItems(scope, [row]))[0] ?? null);
  }

  async ofOrder(scope: TenantScope, codOrderId: string): Promise<readonly ReturnRecord[]> {
    return this.withItems(scope, await this.records.find(scope, { where: { codOrderId }, order: { id: 'ASC' } }));
  }

  async insert(scope: TenantScope, draft: NewReturn): Promise<ReturnRecord> {
    const { items, ...record } = draft;
    const id = this.ids.next();
    await this.records.insert(scope, { ...record, id, createdAt: new Date() });
    for (const item of items) {
      await this.items.insert(scope, { ...item, id: this.ids.next(), storeId: record.storeId, returnId: id });
    }
    return { ...draft, id, conflictAt: null };
  }

  async change(
    scope: TenantScope,
    id: string,
    from: ReturnState,
    patch: Partial<Pick<ReturnRecord, 'state' | 'parcelId' | 'openedAt' | 'conflictAt'>>,
  ): Promise<boolean> {
    return (await this.records.update(scope, { id, state: from }, patch)) > 0;
  }

  private async withItems(scope: TenantScope, rows: readonly ReturnRecordEntity[]): Promise<ReturnRecord[]> {
    if (rows.length === 0) return [];
    const where = { returnId: In(rows.map(({ id }) => id)) };
    const items = await this.items.find(scope, { where, order: { id: 'ASC' } });
    return rows.map((row) => ({
      id: row.id,
      storeId: String(row.storeId),
      codOrderId: row.codOrderId,
      kind: row.kind,
      state: row.state,
      parcelId: row.parcelId,
      exchangeOrderId: row.exchangeOrderId,
      openedAt: row.openedAt,
      openedById: row.openedById,
      conflictAt: row.conflictAt,
      items: items
        .filter(({ returnId }) => returnId === row.id)
        .map(({ itemId, productId, variantId, quantity }) => ({ itemId, productId, variantId, quantity })),
    }));
  }
}

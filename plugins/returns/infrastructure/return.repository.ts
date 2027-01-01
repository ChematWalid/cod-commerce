import {
  SNOWFLAKE_ID_GENERATOR,
  type SnowflakeIdGeneratorPort,
  type TenantRepository,
  TenantRepositoryFactory,
} from '@cod/plugin-tenancy';
import { returnedUnitIdOf, type ReturnLine, type ReturnState, type TenantScope } from '@cod/shared';
import { Inject, Injectable } from '@nestjs/common';
import { In, MoreThan } from 'typeorm';
import type { ArrivedLine, ExpectedUnits, RefusedMark } from '../domain/units';
import type {
  ArrivedChoice,
  NewReturn,
  ProcessClaim,
  ReturnRecord,
  ReturnsStore,
} from '../domain/ports/returns-store.port';
import { ReturnRecordItemEntity } from './return-record-item.entity';
import { ReturnRecordLineEntity } from './return-record-line.entity';
import { ReturnRecordEntity } from './return-record.entity';

/** The business's returns through `TenantRepository` (ADR 0002). */
@Injectable()
export class ReturnRepository implements ReturnsStore {
  private readonly records: TenantRepository<ReturnRecordEntity>;
  private readonly items: TenantRepository<ReturnRecordItemEntity>;
  private readonly lines: TenantRepository<ReturnRecordLineEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    @Inject(SNOWFLAKE_ID_GENERATOR) private readonly ids: SnowflakeIdGeneratorPort,
  ) {
    this.records = repositories.for(ReturnRecordEntity);
    this.items = repositories.for(ReturnRecordItemEntity);
    this.lines = repositories.for(ReturnRecordLineEntity);
  }

  async find(scope: TenantScope, id: string): Promise<ReturnRecord | null> {
    const row = await this.records.findOne(scope, { id });
    return row === null ? null : ((await this.withItems(scope, [row]))[0] ?? null);
  }

  async ofOrder(scope: TenantScope, codOrderId: string): Promise<readonly ReturnRecord[]> {
    return this.withItems(scope, await this.records.find(scope, { where: { codOrderId }, order: { id: 'ASC' } }));
  }

  async ofExchange(scope: TenantScope, exchangeOrderId: string): Promise<readonly ReturnRecord[]> {
    return this.withItems(scope, await this.records.find(scope, { where: { exchangeOrderId }, order: { id: 'ASC' } }));
  }

  async insert(scope: TenantScope, draft: NewReturn): Promise<ReturnRecord> {
    const { items: expected, ...record } = draft;
    const items = expected.map((units) => ({ ...units, refusedQuantity: 0 }));
    const id = this.ids.next();
    await this.records.insert(scope, { ...record, id, createdAt: new Date() });
    await this.addItems(scope, { id, storeId: record.storeId }, expected);
    return { ...record, items, id, processedAt: null, conflictAt: null };
  }

  async change(
    scope: TenantScope,
    id: string,
    from: ReturnState,
    patch: Partial<Pick<ReturnRecord, 'state' | 'parcelId' | 'openedAt' | 'conflictAt'>>,
  ): Promise<boolean> {
    return (await this.records.update(scope, { id, state: from }, patch)) > 0;
  }

  async claim(scope: TenantScope, id: string, { at, actorId, parcelId }: ProcessClaim): Promise<boolean> {
    const by = { processedAt: at, processedById: actorId, parcelId };
    const processed = { ...by, state: 'processed', conflictAt: null } as const;
    return (await this.records.update(scope, { id, state: 'open' }, processed)) > 0;
  }

  async markRefused(scope: TenantScope, { returnId, unitId, refusedQuantity }: RefusedMark): Promise<void> {
    const items = await this.items.find(scope, { where: { returnId } });
    const marked = items.find((item) => returnedUnitIdOf(item) === unitId);
    if (marked === undefined) throw new Error(`Return ${returnId} expects no units ${unitId}`);
    if (marked.refusedQuantity === refusedQuantity) return;
    const { id, variantId } = marked;
    await this.items.update(scope, { id }, { refusedQuantity });
    await this.lines.update(scope, { returnId, variantId, isPaidFirst: true }, { isPaidFirst: false });
  }

  async clearRefused(scope: TenantScope, codOrderId: string): Promise<void> {
    const returns = await this.records.find(scope, { where: { codOrderId } });
    const returnId = In(returns.map(({ id }) => id));
    await this.items.update(scope, { returnId, refusedQuantity: MoreThan(0) }, { refusedQuantity: 0 });
    await this.lines.update(scope, { returnId, isPaidFirst: true }, { isPaidFirst: false });
  }

  async linesOf(scope: TenantScope, returnId: string): Promise<readonly ArrivedLine[]> {
    const lines = await this.lines.find(scope, { where: { returnId }, order: { id: 'ASC' } });
    return lines.map(({ productId, variantId, restockQty, damagedQty, missingQty, isPaidFirst }) => ({
      ...{ productId, variantId, restockQty, damagedQty, missingQty, isPaidFirst },
    }));
  }

  async choose(scope: TenantScope, { returnId, variantId, isPaidFirst }: ArrivedChoice): Promise<void> {
    if ((await this.lines.update(scope, { returnId, variantId }, { isPaidFirst })) === 0) {
      throw new Error(`Return ${returnId} has no line of variant ${variantId}`);
    }
  }

  async addLines(
    scope: TenantScope,
    { id: returnId, storeId }: ReturnRecord,
    lines: readonly ReturnLine[],
  ): Promise<void> {
    for (const line of lines) await this.lines.insert(scope, { ...line, id: this.ids.next(), storeId, returnId });
  }

  private async addItems(
    scope: TenantScope,
    { id: returnId, storeId }: Pick<ReturnRecord, 'id' | 'storeId'>,
    items: readonly ExpectedUnits[],
  ): Promise<void> {
    for (const { itemId, componentId, productId, variantId, quantity } of items) {
      const units = { itemId, componentId, productId, variantId, quantity, refusedQuantity: 0 };
      await this.items.insert(scope, { ...units, id: this.ids.next(), storeId, returnId });
    }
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
      processedAt: row.processedAt,
      conflictAt: row.conflictAt,
      items: items
        .filter(({ returnId }) => returnId === row.id)
        .map(({ itemId, componentId, productId, variantId, quantity, refusedQuantity }) => ({
          ...{ itemId, componentId, productId, variantId, quantity, refusedQuantity },
        })),
    }));
  }
}

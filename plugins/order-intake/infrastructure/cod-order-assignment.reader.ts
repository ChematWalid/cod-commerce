import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { type CodOrderState, isSnowflake, OPEN_ORDER_STATES, RECLAIMABLE_STATE, type TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import type { SelectQueryBuilder } from 'typeorm';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { CodOrderEntity } from './cod-order.entity';

/** What distribution decides an order's assignee from (D4409, D4415). Ids are decimal strings. */
export interface AssignmentFacts {
  readonly codOrderId: string;
  readonly storeId: string;
  readonly status: CodOrderState;
  readonly isSpam: boolean;
  readonly assigneeId: string | null;
  readonly assignedAt: Date | null;
  readonly hops: number;
  readonly flagged: boolean;
  readonly lastTouchedAt: Date | null;
  readonly createdAt: Date;
  readonly wilayaCode: string;
  readonly source: string;
  readonly total: number;
  /** The order's distinct products, from its lines (m2); a line recorded before products were kept adds none. */
  readonly productIds: readonly string[];
}

/** An order reclaim may take back, as the scan saw it (no lock: the reclaim re-checks under the row lock, M1). */
export interface ReclaimCandidate {
  readonly codOrderId: string;
  readonly assigneeId: string;
}

/** When the reclaim clock started (D4413, m7): the later of assigned and touched (`GREATEST` skips nulls), else placed. */
const CLOCK_START = 'COALESCE(GREATEST(o.assignedAt, o.lastTouchedAt), o.createdAt)';

type FactsRow = Pick<
  CodOrderEntity,
  | 'id'
  | 'storeId'
  | 'status'
  | 'isSpam'
  | 'assigneeId'
  | 'assignedAt'
  | 'assignmentHops'
  | 'assignmentFlagged'
  | 'lastTouchedAt'
  | 'createdAt'
  | 'wilayaCode'
  | 'source'
  | 'total'
>;

const factsOfRow = (row: FactsRow, productIds: readonly string[]): AssignmentFacts => ({
  codOrderId: row.id,
  storeId: String(row.storeId),
  status: row.status,
  isSpam: row.isSpam,
  assigneeId: row.assigneeId,
  assignedAt: row.assignedAt,
  hops: row.assignmentHops,
  flagged: row.assignmentFlagged,
  lastTouchedAt: row.lastTouchedAt,
  createdAt: row.createdAt,
  wilayaCode: row.wilayaCode,
  source: row.source,
  total: row.total,
  productIds,
});

/**
 * Distribution's reads of `cod_order` (D4403): one order's facts, each assignee's open load and the orders reclaim
 * may take back. Every read names the scope's business, so another business's order or load is never seen; the open
 * reads match the partial index `cod_order_open_assignee`.
 */
@Injectable()
export class CodOrderAssignmentReader {
  private readonly orders: TenantRepository<CodOrderEntity>;
  private readonly items: TenantRepository<CodOrderItemEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
    this.items = repositories.for(CodOrderItemEntity);
  }

  /**
   * The facts of the business's order `codOrderId`, or undefined. With `lock` the `cod_order` row is locked for the
   * caller's transaction (which it needs); its lines are read without a lock.
   */
  async factsOf(
    scope: TenantScope,
    codOrderId: string,
    options: { readonly lock: boolean },
  ): Promise<AssignmentFacts | undefined> {
    if (!isSnowflake(codOrderId)) return undefined;
    const query = tenantQuery(scope, this.orders, 'o').andWhere('o.id = :codOrderId', { codOrderId });
    const row = await (options.lock ? query.setLock('pessimistic_write') : query).getOne();
    if (row === null) return undefined;
    const lines = await this.items.find(scope, { select: { productId: true }, where: { codOrderId: row.id } });
    const productIds = [...new Set(lines.flatMap(({ productId }) => (productId === null ? [] : [productId])))];
    return factsOfRow(row, productIds);
  }

  /**
   * The open orders (D4402) each of `administratorIds` holds, on `storeIds` only when given (the summary's reach,
   * D4424); an id holding none counts 0.
   */
  async openCountsByAssignee(
    scope: TenantScope,
    administratorIds: readonly string[],
    storeIds?: readonly string[],
  ): Promise<ReadonlyMap<string, number>> {
    const counts = new Map(administratorIds.map((id) => [id, 0]));
    if (administratorIds.length === 0) return counts;
    const rows = await this.open(scope, storeIds)
      .select('o.assigneeId', 'assigneeId')
      .addSelect('COUNT(*)::int', 'count')
      .andWhere('o.assigneeId IN (:...administratorIds)', { administratorIds: [...administratorIds] })
      .groupBy('o.assigneeId')
      .getRawMany<{ assigneeId: string; count: number }>();
    for (const { assigneeId, count } of rows) counts.set(assigneeId, count);
    return counts;
  }

  /**
   * Up to `limit` assigned, unflagged `Pending` orders (M3) whose clock started before `cutoff`, oldest clock first.
   */
  async reclaimCandidates(scope: TenantScope, cutoff: Date, limit: number): Promise<readonly ReclaimCandidate[]> {
    const rows = await tenantQuery(scope, this.orders, 'o')
      .select(['o.id', 'o.assigneeId'])
      .andWhere('o.status = :reclaimable', { reclaimable: RECLAIMABLE_STATE })
      .andWhere('o.isSpam = false')
      .andWhere('o.assigneeId IS NOT NULL')
      .andWhere('o.assignmentFlagged = false')
      .andWhere(`${CLOCK_START} < :cutoff`, { cutoff })
      .orderBy(CLOCK_START, 'ASC')
      .addOrderBy('o.id', 'ASC')
      .limit(limit)
      .getMany();
    return rows.map(({ id, assigneeId }) => ({ codOrderId: id, assigneeId: String(assigneeId) }));
  }

  /** The business's open orders nobody holds, on `storeIds` only when given. */
  unassignedOpenCount(scope: TenantScope, storeIds?: readonly string[]): Promise<number> {
    return this.open(scope, storeIds).andWhere('o.assigneeId IS NULL').getCount();
  }

  /** The business's open orders reclaim gave up on (D4415), on `storeIds` only when given. */
  flaggedOpenCount(scope: TenantScope, storeIds?: readonly string[]): Promise<number> {
    return this.open(scope, storeIds).andWhere('o.assignmentFlagged = true').getCount();
  }

  /** The business's open orders (D4402): an open state, not spam; on `storeIds` only when given (empty: none). */
  private open(scope: TenantScope, storeIds?: readonly string[]): SelectQueryBuilder<CodOrderEntity> {
    const query = tenantQuery(scope, this.orders, 'o')
      .andWhere('o.status IN (:...openStates)', { openStates: [...OPEN_ORDER_STATES] })
      .andWhere('o.isSpam = false');
    return storeIds === undefined ? query : query.andWhere('o.storeId = ANY(:storeIds)', { storeIds: [...storeIds] });
  }
}

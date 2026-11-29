import { RequestTenantScope, type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { toBusinessId } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Brackets, type SelectQueryBuilder, type WhereExpressionBuilder } from 'typeorm';
import type {
  CodOrderListEntry,
  CodOrderListItem,
  CodOrderListQuery,
  CodOrderListScope,
} from '../domain/cod-order-list';
import type { CodOrderListPort } from '../domain/ports/cod-order-list.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { CodOrderEntity } from './cod-order.entity';
import { toRequestContext } from './request-context';

const ALIAS = 'o';
/** The raw column carrying a row's `createdAt` to the microsecond, as the cursor needs it. */
const CURSOR_AT_COLUMN = 'cursor_at';
/** `createdAt` as UTC ISO text with six fraction digits: a JS `Date` would cut it to the millisecond. */
const CURSOR_AT_SQL = `to_char(${ALIAS}."createdAt" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

interface CursorRaw {
  readonly [CURSOR_AT_COLUMN]: string;
}

/** The row's store; `CHK_cod_order_store` makes it present, so a missing one is a broken table, never a blank. */
function storeIdOf(row: CodOrderEntity): string {
  if (row.storeId === null) throw new Error(`cod_order ${row.id} has no store`);
  return row.storeId;
}

const itemOf = (row: CodOrderEntity): CodOrderListItem => ({
  id: row.id,
  orderId: row.orderId,
  orderNumber: row.orderNumber,
  storeId: storeIdOf(row),
  status: row.status,
  isSpam: row.isSpam,
  assigneeId: row.assigneeId,
  wilayaCode: row.wilayaCode,
  communeOns: row.communeOns,
  deliveryType: row.deliveryType,
  phoneE164: row.phoneE164,
  customerName: row.customerName,
  itemCount: row.itemCount,
  total: row.total,
  discountTotal: row.discountTotal,
  hasDiscount: row.hasDiscount,
  source: row.source,
  channel: row.channel,
  signals: row.signals,
  createdAt: row.createdAt,
  statusSince: row.statusSince,
});

/** `storeId IN (:all) OR (storeId IN (:assigned) AND assigneeId = :me)`, each side only when it names a store. */
const inScope = (scope: CodOrderListScope): Brackets =>
  new Brackets((where: WhereExpressionBuilder) => {
    if (scope.allStoreIds.length > 0) {
      where.orWhere(`${ALIAS}.storeId IN (:...allStoreIds)`, { allStoreIds: [...scope.allStoreIds] });
    }
    const { assigned } = scope;
    if (assigned === undefined || assigned.storeIds.length === 0) return;
    where.orWhere(`(${ALIAS}.storeId IN (:...assignedStoreIds) AND ${ALIAS}.assigneeId = :assigneeId)`, {
      assignedStoreIds: [...assigned.storeIds],
      assigneeId: assigned.administratorId,
    });
  });

/** Narrows a business-scoped select to the query's scope, status and keyset position. */
function narrowed(
  select: SelectQueryBuilder<CodOrderEntity>,
  query: CodOrderListQuery,
): SelectQueryBuilder<CodOrderEntity> {
  select.andWhere(inScope(query.scope));
  if (query.status !== undefined) select.andWhere(`${ALIAS}.status = :status`, { status: query.status });
  if (query.after !== undefined) {
    select.andWhere(`(${ALIAS}.createdAt, ${ALIAS}.id) < (CAST(:afterAt AS timestamptz), CAST(:afterId AS bigint))`, {
      afterAt: query.after.at,
      afterId: query.after.id,
    });
  }
  return select;
}

/**
 * {@link CodOrderListPort} over `cod_order` through `tenantQuery` (ADR 0002): the business filter is locked into the
 * select, which then names the stores. The `(businessId, storeId, status, createdAt, id)` index serves it.
 */
@Injectable()
export class CodOrderListRepository implements CodOrderListPort {
  private readonly orders: TenantRepository<CodOrderEntity>;

  constructor(repositories: TenantRepositoryFactory) {
    this.orders = repositories.for(CodOrderEntity);
  }

  async list(ctx: OperationContext, query: CodOrderListQuery): Promise<readonly CodOrderListEntry[]> {
    const scope = new RequestTenantScope(toRequestContext(ctx), toBusinessId(query.businessId));
    const select = narrowed(tenantQuery(scope, this.orders, ALIAS), query)
      .addSelect(CURSOR_AT_SQL, CURSOR_AT_COLUMN)
      .orderBy(`${ALIAS}.createdAt`, 'DESC')
      .addOrderBy(`${ALIAS}.id`, 'DESC')
      .limit(query.limit);
    const { entities, raw } = await select.getRawAndEntities<CursorRaw>();
    // Without joins TypeORM answers one raw row per entity, in the same order.
    return entities.map((row, index) => {
      const at = raw[index]?.[CURSOR_AT_COLUMN];
      if (at === undefined) throw new Error('A cod_order list row came back without its cursor');
      return { item: itemOf(row), cursor: { at, id: row.id } };
    });
  }
}

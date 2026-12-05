import { RequestTenantScope, type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import { SPAM_DUPLICATE_WINDOW_HOURS, toBusinessId } from '@cod/shared';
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

/** The raw column carrying whether a row has a duplicate twin. */
const DUPLICATE_COLUMN = 'is_duplicate';
/**
 * A pending twin of the same store, phone and variant created within the window either side (D4512). Correlated on
 * the outer row's business and store, so another business's or store's orders never match; the window is data.
 */
const DUPLICATE_SQL = `(${ALIAS}.status = 'Pending' AND EXISTS (
  SELECT 1 FROM cod_order twin
  JOIN cod_order_item twin_line ON twin_line."businessId" = twin."businessId" AND twin_line."storeId" = twin."storeId"
    AND twin_line."codOrderId" = twin.id
  JOIN cod_order_item own_line ON own_line."businessId" = ${ALIAS}."businessId" AND own_line."storeId" = ${ALIAS}."storeId"
    AND own_line."codOrderId" = ${ALIAS}.id AND own_line."variantId" = twin_line."variantId"
  WHERE twin."businessId" = ${ALIAS}."businessId" AND twin."storeId" = ${ALIAS}."storeId" AND twin.id <> ${ALIAS}.id
    AND twin.status = 'Pending'
    AND twin."phoneE164" = ${ALIAS}."phoneE164"
    AND twin."createdAt" BETWEEN ${ALIAS}."createdAt" - (CAST(:duplicateWindowHours AS integer) * interval '1 hour')
      AND ${ALIAS}."createdAt" + (CAST(:duplicateWindowHours AS integer) * interval '1 hour')))`;

interface ListRaw {
  readonly [CURSOR_AT_COLUMN]: string;
  readonly [DUPLICATE_COLUMN]: boolean;
}

/** The row's store; `CHK_cod_order_store` makes it present, so a missing one is a broken table, never a blank. */
function storeIdOf(row: CodOrderEntity): string {
  if (row.storeId === null) throw new Error(`cod_order ${row.id} has no store`);
  return row.storeId;
}

const itemOf = (row: CodOrderEntity, isDuplicate: boolean): CodOrderListItem => ({
  id: row.id,
  orderId: row.orderId,
  orderNumber: row.orderNumber,
  storeId: storeIdOf(row),
  status: row.status,
  isSpam: row.isSpam,
  isDuplicate,
  riskLevel: row.riskLevel,
  riskReasons: row.riskReasons ?? [],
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
export const inScope = (scope: CodOrderListScope): Brackets =>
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
  if (query.isDuplicate !== undefined) {
    select.andWhere(query.isDuplicate ? DUPLICATE_SQL : `NOT ${DUPLICATE_SQL}`);
  }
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
      .addSelect(DUPLICATE_SQL, DUPLICATE_COLUMN)
      .setParameter('duplicateWindowHours', SPAM_DUPLICATE_WINDOW_HOURS)
      .orderBy(`${ALIAS}.createdAt`, 'DESC')
      .addOrderBy(`${ALIAS}.id`, 'DESC')
      .limit(query.limit);
    const { entities, raw } = await select.getRawAndEntities<ListRaw>();
    // Without joins TypeORM answers one raw row per entity, in the same order.
    return entities.map((row, index) => {
      const at = raw[index]?.[CURSOR_AT_COLUMN];
      if (at === undefined) throw new Error('A cod_order list row came back without its cursor');
      return { item: itemOf(row, raw[index]?.[DUPLICATE_COLUMN] === true), cursor: { at, id: row.id } };
    });
  }
}

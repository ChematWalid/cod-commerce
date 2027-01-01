import { RequestTenantScope, type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import {
  cashToCollectOf,
  orderExchangeOf,
  SPAM_DUPLICATE_WINDOW_HOURS,
  takesAcceptance,
  toBusinessId,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { Brackets, type SelectQueryBuilder, type WhereExpressionBuilder } from 'typeorm';
import { payoutStateOf } from '../domain/awaiting-payout';
import type {
  CodOrderListEntry,
  CodOrderListItem,
  CodOrderListQuery,
  CodOrderListScope,
} from '../domain/cod-order-list';
import { partlyAcceptedMarkOf } from '../domain/order-outcome';
import type { CodOrderListPort } from '../domain/ports/cod-order-list.port';
import type { OperationContext } from '../domain/ports/operation-context.port';
import { CodOrderEntity } from './cod-order.entity';
import { DUPLICATE_SQL, DUPLICATE_WINDOW_PARAMETER, LIST_ALIAS, listFilterWhere } from './cod-order-list.filters';
import { OrdersInDoubtRegistry } from './orders-in-doubt.registry';
import { toRequestContext } from './request-context';

const ALIAS = LIST_ALIAS;
const COUNTED_ALIAS = 'counted';
const DOUBT_BUSINESS_PARAMETER = 'doubtBusinessId';
/** The raw column carrying a row's `createdAt` to the microsecond, as the cursor needs it. */
const CURSOR_AT_COLUMN = 'cursor_at';
/** What the list is ordered by: the tracking page by dispatch, every other by creation. */
type SortColumn = 'createdAt' | 'dispatchedAt';
const sortOf = ({ filter }: CodOrderListQuery): SortColumn =>
  filter?.tracking === undefined ? 'createdAt' : 'dispatchedAt';
/** The sort time as UTC ISO text with six fraction digits: a JS `Date` would cut it to the millisecond. */
const cursorAtSql = (column: SortColumn): string =>
  `to_char(${ALIAS}."${column}" AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`;

/** The raw column carrying whether a row has a duplicate twin. */
const DUPLICATE_COLUMN = 'is_duplicate';

interface ListRaw {
  readonly [CURSOR_AT_COLUMN]: string;
  readonly [DUPLICATE_COLUMN]: boolean;
}

/** The row's store; `CHK_cod_order_store` makes it present, so a missing one is a broken table, never a blank. */
function storeIdOf(row: CodOrderEntity): string {
  if (row.storeId === null) throw new Error(`cod_order ${row.id} has no store`);
  return row.storeId;
}

const trackingOf = (row: CodOrderEntity): CodOrderListItem['tracking'] => ({
  carrierAccountId: row.carrierAccountId,
  trackingNumber: row.trackingNumber,
  trackingStatus: row.trackingStatus,
  rawTrackingStatus: row.rawTrackingStatus,
  trackingStatusSince: row.trackingStatusSince,
  dispatchedAt: row.dispatchedAt,
  lateSince: row.lateSince,
  payoutState: payoutStateOf(row),
  hasCourierNotes: row.hasCourierNotes,
  labelStatusId: row.labelStatusId,
  deliveredAt: row.deliveredAt,
  acceptanceId: row.acceptanceId,
  takesAcceptance: takesAcceptance(row),
});

const itemOf = (row: CodOrderEntity, isDuplicate: boolean): CodOrderListItem => ({
  id: row.id,
  orderId: row.orderId,
  orderNumber: row.orderNumber,
  storeId: storeIdOf(row),
  status: row.status,
  isSpam: row.isSpam,
  isDuplicate,
  isLost: row.lostAt !== null,
  riskLevel: row.riskLevel,
  riskReasons: row.riskReasons ?? [],
  assigneeId: row.assigneeId,
  wilayaCode: row.wilayaCode,
  communeOns: row.communeOns,
  deliveryType: row.deliveryType,
  // shortcut: shown to every `orders.view` holder within reach; P9.S1 gates it on `isMasked` here (D4204).
  phoneE164: row.phoneE164,
  customerName: row.customerName,
  itemCount: row.itemCount,
  total: row.total,
  collect: cashToCollectOf(row),
  ...partlyAcceptedMarkOf(row),
  exchangeState: orderExchangeOf(row)?.money?.state ?? null,
  discountTotal: row.discountTotal,
  hasDiscount: row.hasDiscount,
  source: row.source,
  channel: row.channel,
  signals: row.signals,
  createdAt: row.createdAt,
  statusSince: row.statusSince,
  scheduledAt: row.scheduledAt,
  confirmedAt: row.confirmedAt,
  customStatusId: row.customStatusId,
  cancelReasonId: row.cancelReasonId,
  buyerOrdersBefore: row.buyerOrdersBefore,
  address: row.address,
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

/** Rows strictly older (`after`) or newer (`before`) than `cursor` in the `(column, id)` order. */
const beyond = (column: SortColumn, side: 'after' | 'before'): string =>
  `(${ALIAS}.${column}, ${ALIAS}.id) ${side === 'after' ? '<' : '>'} (CAST(:${side}At AS timestamptz), CAST(:${side}Id AS bigint))`;

/** Narrows a business-scoped select to the query's scope, filter and keyset position. */
function narrowed(
  select: SelectQueryBuilder<CodOrderEntity>,
  query: CodOrderListQuery,
): SelectQueryBuilder<CodOrderEntity> {
  select.andWhere(inScope(query.scope));
  if (query.filter !== undefined) select.andWhere(listFilterWhere(query.filter, query.businessId));
  for (const side of ['after', 'before'] as const) {
    const cursor = query[side];
    if (cursor !== undefined) {
      select.andWhere(beyond(sortOf(query), side), { [`${side}At`]: cursor.at, [`${side}Id`]: cursor.id });
    }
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

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly inDoubt: OrdersInDoubtRegistry,
  ) {
    this.orders = repositories.for(CodOrderEntity);
  }

  async list(ctx: OperationContext, query: CodOrderListQuery): Promise<readonly CodOrderListEntry[]> {
    const scope = new RequestTenantScope(toRequestContext(ctx), toBusinessId(query.businessId));
    const direction = query.before === undefined ? 'DESC' : 'ASC';
    const select = this.narrowed(tenantQuery(scope, this.orders, ALIAS), query)
      .addSelect(cursorAtSql(sortOf(query)), CURSOR_AT_COLUMN)
      .addSelect(DUPLICATE_SQL, DUPLICATE_COLUMN)
      .setParameter(DUPLICATE_WINDOW_PARAMETER, SPAM_DUPLICATE_WINDOW_HOURS)
      // A `before` page reads up from its cursor, so the nearest rows come first; it is turned back below.
      .orderBy(`${ALIAS}.${sortOf(query)}`, direction)
      .addOrderBy(`${ALIAS}.id`, direction)
      .limit(query.limit);
    const { entities, raw } = await select.getRawAndEntities<ListRaw>();
    // Without joins TypeORM answers one raw row per entity, in the same order.
    const entries = entities.map((row, index) => {
      const at = raw[index]?.[CURSOR_AT_COLUMN];
      if (at === undefined) throw new Error('A cod_order list row came back without its cursor');
      const item = itemOf(row, raw[index]?.[DUPLICATE_COLUMN] === true);
      const tracked = query.filter?.tracking === undefined ? item : { ...item, tracking: trackingOf(row) };
      return { item: tracked, cursor: { at, id: row.id } };
    });
    return query.before === undefined ? entries : entries.reverse();
  }

  /** The matching ids, read no further than the cap, counted in an outer select (the counts reader's bounded count). */
  async countUpTo(ctx: OperationContext, query: CodOrderListQuery): Promise<number> {
    const scope = new RequestTenantScope(toRequestContext(ctx), toBusinessId(query.businessId));
    const ids = this.narrowed(tenantQuery(scope, this.orders, ALIAS), { ...query, after: undefined, before: undefined })
      .select(`${ALIAS}.id`)
      .setParameter(DUPLICATE_WINDOW_PARAMETER, SPAM_DUPLICATE_WINDOW_HOURS)
      .limit(query.limit);
    return tenantQuery(scope, this.orders, COUNTED_ALIAS)
      .andWhere(`${COUNTED_ALIAS}.id IN (${ids.getQuery()})`, ids.getParameters())
      .getCount();
  }

  private narrowed(
    select: SelectQueryBuilder<CodOrderEntity>,
    query: CodOrderListQuery,
  ): SelectQueryBuilder<CodOrderEntity> {
    if (query.filter?.hasParcelInDoubt === true) {
      const ids = this.inDoubt.idsSql(`CAST(:${DOUBT_BUSINESS_PARAMETER} AS bigint)`);
      select.andWhere(`${ALIAS}.id IN (${ids})`, { [DOUBT_BUSINESS_PARAMETER]: query.businessId });
    }
    return narrowed(select, query);
  }
}

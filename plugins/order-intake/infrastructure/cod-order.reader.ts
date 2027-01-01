import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import {
  type Attribution,
  type CodOrderState,
  type CustomFieldValues,
  type GoodsPlace,
  goodsPlaceOf,
  type OrderChannel,
  type OrderExchange,
  orderExchangeOf,
  SPAM_DUPLICATE_WINDOW_HOURS,
  type TenantScope,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { CodOrderListScope } from '../domain/cod-order-list';
import type { AppliedOfferRecord } from '../domain/rows';
import { type OrderOutcome, orderOutcomeOf } from '../domain/order-outcome';
import { refusedCountOf } from '../domain/order-units';
import { buyerPlacedSql } from './buyer-placed';
import { CodOrderItemComponentRepository } from './cod-order-item-component.repository';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { DUPLICATE_WINDOW_PARAMETER, LIST_ALIAS, TWIN_OF_PARAMETER, TWIN_OF_SQL } from './cod-order-list.filters';
import { inScope } from './cod-order-list.repository';
import { type CodOrderEditSource, editSourceOf } from './cod-order-edit.source';
import { CodOrderEntity } from './cod-order.entity';

/** One line of an order, enough to check its stock. Ids are decimal strings. */
export interface CodOrderLineView {
  readonly variantId: string;
  readonly quantity: number;
}

/** A `cod_order` row as order-ops reads it (D4100): `id` is the public id, `orderId` the Vendure order. */
export interface CodOrderView {
  readonly id: string;
  readonly orderId: string;
  readonly storeId: string;
  readonly orderNumber: string | null;
  readonly status: CodOrderState;
  readonly statusSince: Date;
  readonly deviceId: string | null;
  readonly assigneeId: string | null;
  readonly isSpam: boolean;
  readonly createdAt: Date;
  readonly customStatusId: string | null;
  readonly cancelReasonId: string | null;
  /** The account chosen to carry the order; it may no longer exist. */
  readonly carrierAccountId: string | null;
  /** The stage of the live parcel; null without one. */
  readonly trackingStatus: string | null;
  readonly scheduledAt: Date | null;
  readonly confirmedAt: Date | null;
  /** Null for an order that is no exchange and has none (P5.S3). */
  readonly exchange: OrderExchange | null;
  /** The order whose found parcel this one was made for. */
  readonly foundParcelOfOrderId: string | null;
  readonly outcome: OrderOutcome;
  readonly items: readonly CodOrderLineView[];
}

/** An order made for a parcel another order could no longer follow. */
export type CodOrderForParcel = Pick<CodOrderView, 'id' | 'orderId' | 'storeId' | 'orderNumber'>;

/** Where an order came from (D4306): its channel, its source text and the attribution the buyer arrived with. */
export interface CodOrderSourceView {
  readonly channel: OrderChannel;
  readonly source: string;
  readonly attribution: Attribution | null;
}

/** One order of a buyer's history (D4305): no buyer field, the phone is the asked order's. */
export interface CodOrderHistoryRow {
  readonly id: string;
  readonly orderNumber: string | null;
  readonly status: CodOrderState;
  readonly total: number;
  readonly createdAt: string;
}

/** The buyer of one order: their orders across the business by state, and the latest the caller may list (D4305). */
export interface CodOrderPhoneHistory {
  readonly phoneE164: string;
  readonly byStatus: readonly { readonly status: CodOrderState; readonly isLost: boolean; readonly count: number }[];
  readonly latest: readonly CodOrderHistoryRow[];
}

/** An order's lines subtotal (whole DZD, before discounts and delivery), its offers and its refused units, as an export writes them. */
export interface CodOrderExportFacts {
  readonly subtotal: number;
  readonly appliedOffers: readonly AppliedOfferRecord[];
  readonly refusedUnits: number;
}

/** How many of the business's orders a cancel reason is recorded on. */
export interface CancelReasonCount {
  readonly cancelReasonId: string;
  readonly count: number;
}

const lineOf = ({ variantId, quantity }: CodOrderItemEntity): CodOrderLineView => ({ variantId, quantity });

/** Reads the `cod_order` read model for order-ops (D4100), through `TenantRepository` only (ADR 0002). */
@Injectable()
export class CodOrderReader {
  private readonly orders: TenantRepository<CodOrderEntity>;
  private readonly items: TenantRepository<CodOrderItemEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly components: CodOrderItemComponentRepository,
  ) {
    this.orders = repositories.for(CodOrderEntity);
    this.items = repositories.for(CodOrderItemEntity);
  }

  /**
   * The business's order with public id `id` and its lines when it belongs to one of `storeIds` (the caller's reachable
   * stores); null for another business's or store's or an unknown id.
   */
  async findById(scope: TenantScope, storeIds: readonly string[], id: string): Promise<CodOrderView | null> {
    if (storeIds.length === 0) return null;
    const row = await this.orders.findOne(scope, { id, storeId: In([...storeIds]) });
    if (row === null) return null;
    const lines = await this.items.find(scope, { where: { codOrderId: row.id }, order: { id: 'ASC' } });
    return {
      id: row.id,
      orderId: row.orderId,
      storeId: String(row.storeId),
      orderNumber: row.orderNumber,
      status: row.status,
      statusSince: row.statusSince,
      deviceId: row.deviceId,
      assigneeId: row.assigneeId,
      isSpam: row.isSpam,
      createdAt: row.createdAt,
      customStatusId: row.customStatusId,
      cancelReasonId: row.cancelReasonId,
      carrierAccountId: row.carrierAccountId,
      trackingStatus: row.trackingStatus,
      scheduledAt: row.scheduledAt,
      confirmedAt: row.confirmedAt,
      exchange: orderExchangeOf(row),
      foundParcelOfOrderId: row.foundParcelOfOrderId,
      outcome: orderOutcomeOf(row),
      items: lines.map(lineOf),
    };
  }

  async madeForParcelsOf(scope: TenantScope, codOrderId: string): Promise<readonly CodOrderForParcel[]> {
    const where = { foundParcelOfOrderId: codOrderId };
    const rows = await this.orders.find(scope, { where, order: { id: 'ASC' } });
    return rows.map(({ id, orderId, storeId, orderNumber }) => ({
      id,
      orderId,
      storeId: String(storeId),
      orderNumber,
    }));
  }

  /** The public id of the business's order on Vendure order `orderId`; null for another business's or none. */
  async idOfOrder(scope: TenantScope, orderId: string): Promise<string | null> {
    const row = await this.orders.findOne(scope, { orderId });
    return row?.id ?? null;
  }

  /** Where the goods of the business's order on Vendure order `orderId` are; null for an unknown one. */
  async goodsPlaceOf(scope: TenantScope, orderId: string): Promise<GoodsPlace | null> {
    const row = await this.orders.findOne(scope, { orderId });
    return row && goodsPlaceOf(row);
  }

  /** Whether the business's order on Vendure order `orderId` exchanges another one; false for an unknown one. */
  async isExchange(scope: TenantScope, orderId: string): Promise<boolean> {
    const row = await this.orders.findOne(scope, { orderId });
    return row !== null && row.exchangeOfOrderId !== null;
  }

  /** The custom field values of the business's order `codOrderId` (D4307); `{}` for an unknown order or none set. */
  async customFieldValuesOf(scope: TenantScope, codOrderId: string): Promise<CustomFieldValues> {
    const row = await this.orders.findOne(scope, { id: codOrderId });
    return row?.customFieldValues ?? {};
  }

  /** Where the business's order `id` came from (D4306); null for an unknown or another business's id. */
  async sourceOf(scope: TenantScope, id: string): Promise<CodOrderSourceView | null> {
    const row = await this.orders.findOne(scope, { id });
    return row === null ? null : { channel: row.channel, source: row.source, attribution: row.attribution };
  }

  /** The business's order `id` as an edit rebuilds it, lines in placement order; null for none (D4310). */
  async findForEdit(scope: TenantScope, id: string): Promise<CodOrderEditSource | null> {
    const row = await this.orders.findOne(scope, { id });
    if (row === null) return null;
    const lines = await this.items.find(scope, { where: { codOrderId: row.id }, order: { id: 'ASC' } });
    const items = await this.components.withComponents(scope, lines);
    return editSourceOf(row, items);
  }

  /**
   * The buyer history of the business's order `id` by its own phone (D4305, index `(businessId, phoneE164)`): every
   * order of the business counted by state, and the newest `limit` within `reach` (the order list's); null for none.
   */
  async phoneHistoryOf(
    scope: TenantScope,
    id: string,
    reach: CodOrderListScope,
    limit: number,
  ): Promise<CodOrderPhoneHistory | null> {
    const order = await this.orders.findOne(scope, { id });
    if (order === null) return null;
    const { phoneE164 } = order;
    const byStatus = await tenantQuery(scope, this.orders, 'o')
      .select('o.status', 'status')
      .addSelect('o."lostAt" IS NOT NULL', 'isLost')
      .addSelect('COUNT(*)::int', 'count')
      .andWhere('o.phoneE164 = :phoneE164', { phoneE164 })
      .andWhere(buyerPlacedSql('o'))
      .groupBy('o.status')
      .addGroupBy('o."lostAt" IS NOT NULL')
      .getRawMany<{ status: CodOrderState; isLost: boolean; count: number }>();
    const latest = await tenantQuery(scope, this.orders, 'o')
      .andWhere('o.phoneE164 = :phoneE164', { phoneE164 })
      .andWhere(buyerPlacedSql('o'))
      .andWhere(inScope(reach))
      .orderBy('o.createdAt', 'DESC')
      .addOrderBy('o.id', 'DESC')
      .limit(limit)
      .getMany();
    const rowOf = (row: CodOrderEntity): CodOrderHistoryRow => ({
      ...{ id: row.id, orderNumber: row.orderNumber, status: row.status, total: row.total },
      createdAt: row.createdAt.toISOString(),
    });
    return { phoneE164, byStatus, latest: latest.map(rowOf) };
  }

  /** For each cancel reason of the business that orders of `storeIds` record, how many do. */
  async countByCancelReason(scope: TenantScope, storeIds: readonly string[]): Promise<readonly CancelReasonCount[]> {
    if (storeIds.length === 0) return [];
    const rows = await tenantQuery(scope, this.orders, 'o')
      .select('o.cancelReasonId', 'cancelReasonId')
      .addSelect('COUNT(*)::int', 'count')
      .andWhere('o.storeId IN (:...storeIds)', { storeIds: [...storeIds] })
      .andWhere('o.cancelReasonId IS NOT NULL')
      .groupBy('o.cancelReasonId')
      .getRawMany<CancelReasonCount>();
    return rows.map(({ cancelReasonId, count }) => ({ cancelReasonId, count }));
  }

  /**
   * The public ids of the business's pending twins of order `id` (D4512: same store, phone and a shared variant within
   * the window) in `storeIds`, oldest first (tie: lower id); none when `id` is not pending or out of reach (P4.S5b).
   */
  async twinsOf(scope: TenantScope, storeIds: readonly string[], id: string): Promise<readonly string[]> {
    if (storeIds.length === 0) return [];
    const rows = await tenantQuery(scope, this.orders, LIST_ALIAS)
      .select(`${LIST_ALIAS}.id`, 'id')
      .andWhere(`${LIST_ALIAS}.storeId IN (:...storeIds)`, { storeIds: [...storeIds] })
      .andWhere(TWIN_OF_SQL, { [TWIN_OF_PARAMETER]: id, [DUPLICATE_WINDOW_PARAMETER]: SPAM_DUPLICATE_WINDOW_HOURS })
      .orderBy(`${LIST_ALIAS}.createdAt`, 'ASC')
      .addOrderBy(`${LIST_ALIAS}.id`, 'ASC')
      .getRawMany<{ id: string }>();
    return rows.map((row) => row.id);
  }

  /**
   * What an order export writes beyond a list row (D4209), for the business's orders `ids` (a list page's, already
   * within the caller's reach): each one's lines subtotal, applied offers and refused units. Two reads per page, two more when it holds a partly accepted order, never one per order.
   */
  async exportFactsOf(scope: TenantScope, ids: readonly string[]): Promise<ReadonlyMap<string, CodOrderExportFacts>> {
    if (ids.length === 0) return new Map();
    const orders = await this.orders.find(scope, {
      where: { id: In([...ids]) },
      select: { id: true, appliedOffers: true, acceptedTotal: true },
    });
    const sums = await tenantQuery(scope, this.items, 'line')
      .select('line.codOrderId', 'codOrderId')
      .addSelect('SUM(line.totalPrice)::int', 'subtotal')
      .andWhere('line.codOrderId IN (:...exportIds)', { exportIds: [...ids] })
      .groupBy('line.codOrderId')
      .getRawMany<{ codOrderId: string; subtotal: number }>();
    const subtotals = new Map(sums.map((sum) => [sum.codOrderId, sum.subtotal]));
    const refused = await this.refusedCountsOf(
      scope,
      orders.filter(({ acceptedTotal }) => acceptedTotal !== null).map(({ id }) => id),
    );
    return new Map(
      orders.map(({ id, appliedOffers }) => [
        id,
        { subtotal: subtotals.get(id) ?? 0, appliedOffers, refusedUnits: refused.get(id) ?? 0 },
      ]),
    );
  }

  private async refusedCountsOf(scope: TenantScope, ids: readonly string[]): Promise<ReadonlyMap<string, number>> {
    if (ids.length === 0) return new Map();
    const lines = await this.items.find(scope, { where: { codOrderId: In([...ids]) } });
    const items = await this.components.withComponents(scope, lines);
    return new Map(ids.map((id) => [id, refusedCountOf(items.filter(({ codOrderId }) => codOrderId === id))]));
  }
}

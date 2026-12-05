import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { CodOrderState, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { AppliedOfferRecord } from '../domain/rows';
import { CodOrderItemEntity } from './cod-order-item.entity';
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
  readonly scheduledAt: Date | null;
  readonly confirmedAt: Date | null;
  readonly items: readonly CodOrderLineView[];
}

/** An order's lines subtotal (whole DZD, before discounts and delivery) and the offers it applied, as an export writes them. */
export interface CodOrderExportFacts {
  readonly subtotal: number;
  readonly appliedOffers: readonly AppliedOfferRecord[];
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

  constructor(repositories: TenantRepositoryFactory) {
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
      scheduledAt: row.scheduledAt,
      confirmedAt: row.confirmedAt,
      items: lines.map(lineOf),
    };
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
   * What an order export writes beyond a list row (D4209), for the business's orders `ids` (a list page's, already
   * within the caller's reach): each one's lines subtotal and applied offers. Two reads per page, never per order.
   */
  async exportFactsOf(scope: TenantScope, ids: readonly string[]): Promise<ReadonlyMap<string, CodOrderExportFacts>> {
    if (ids.length === 0) return new Map();
    const orders = await this.orders.find(scope, {
      where: { id: In([...ids]) },
      select: { id: true, appliedOffers: true },
    });
    const sums = await tenantQuery(scope, this.items, 'line')
      .select('line.codOrderId', 'codOrderId')
      .addSelect('SUM(line.totalPrice)::int', 'subtotal')
      .andWhere('line.codOrderId IN (:...exportIds)', { exportIds: [...ids] })
      .groupBy('line.codOrderId')
      .getRawMany<{ codOrderId: string; subtotal: number }>();
    const subtotals = new Map(sums.map((sum) => [sum.codOrderId, sum.subtotal]));
    return new Map(
      orders.map((row) => [row.id, { subtotal: subtotals.get(row.id) ?? 0, appliedOffers: row.appliedOffers }]),
    );
  }
}

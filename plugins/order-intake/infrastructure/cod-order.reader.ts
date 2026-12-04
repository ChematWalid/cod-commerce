import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type { CodOrderState, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { CodOrderItemKind } from '../domain/rows';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { CodOrderEntity } from './cod-order.entity';

/** One line of an order, enough to rebuild its cart (#353) or check its stock. Ids are decimal strings. */
export interface CodOrderLineView {
  readonly variantId: string;
  readonly productId: string | null;
  readonly quantity: number;
  readonly unitPrice: number;
  readonly kind: CodOrderItemKind | null;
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
  readonly customerName: string;
  readonly phone: string;
  /** Whole DZD. */
  readonly total: number;
  readonly createdAt: Date;
  readonly customStatusId: string | null;
  readonly cancelReasonId: string | null;
  readonly scheduledAt: Date | null;
  readonly confirmedAt: Date | null;
  readonly items: readonly CodOrderLineView[];
}

/** How many of the business's orders a cancel reason is recorded on. */
export interface CancelReasonCount {
  readonly cancelReasonId: string;
  readonly count: number;
}

const lineOf = ({ variantId, productId, quantity, unitPrice, kind }: CodOrderItemEntity): CodOrderLineView => ({
  variantId,
  productId,
  quantity,
  unitPrice,
  kind,
});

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
      customerName: row.customerName,
      phone: row.phoneE164,
      total: row.total,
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
}

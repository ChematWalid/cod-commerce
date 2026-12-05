import { type TenantRepository, TenantRepositoryFactory, tenantQuery } from '@cod/plugin-tenancy';
import type {
  CodOrderState,
  CustomFieldValues,
  OrderChannel,
  ShippingPriceSource,
  TenantScope,
} from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { In } from 'typeorm';
import type { AppliedOfferRecord } from '../domain/rows';
import type { CodOrderEditItem } from './cod-order.projector';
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

/** An order as an edit rebuilds it (D4310): its totals, offers, buyer, delivery and every line with its token facts. */
export interface CodOrderEditSource {
  readonly id: string;
  readonly orderId: string;
  readonly storeId: string;
  readonly status: CodOrderState;
  readonly channel: OrderChannel;
  readonly total: number;
  readonly discountTotal: number;
  readonly customerName: string;
  readonly phoneE164: string;
  readonly wilayaCode: string;
  readonly communeOns: number;
  readonly address: string | null;
  readonly deliveryType: string;
  readonly buyerNote: string | null;
  /** Null on a row an edit never touched: the engine's quote. */
  readonly shippingPriceSource: ShippingPriceSource | null;
  readonly appliedOffers: readonly AppliedOfferRecord[];
  readonly buyerOrdersBefore: number;
  readonly items: readonly CodOrderEditItem[];
}

/** One `cod_order_item` row without its ids and scope, as {@link CodOrderProjector.applyEdit} takes it back. */
const editItemOf = (item: CodOrderItemEntity): CodOrderEditItem => ({
  variantId: item.variantId,
  productId: item.productId,
  quantity: item.quantity,
  unitPrice: item.unitPrice,
  totalPrice: item.totalPrice,
  offerIds: [...item.offerIds],
  kind: item.kind,
  originalUnitPrice: item.originalUnitPrice,
  giftOfferId: item.giftOfferId,
  addonOfferId: item.addonOfferId,
  parentVariantId: item.parentVariantId,
});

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

  /** The custom field values of the business's order `codOrderId` (D4307); `{}` for an unknown order or none set. */
  async customFieldValuesOf(scope: TenantScope, codOrderId: string): Promise<CustomFieldValues> {
    const row = await this.orders.findOne(scope, { id: codOrderId });
    return row?.customFieldValues ?? {};
  }

  /** The business's order `id` as an edit rebuilds it, lines in placement order; null for none (D4310). */
  async findForEdit(scope: TenantScope, id: string): Promise<CodOrderEditSource | null> {
    const row = await this.orders.findOne(scope, { id });
    if (row === null) return null;
    const items = await this.items.find(scope, { where: { codOrderId: row.id }, order: { id: 'ASC' } });
    const { orderId, status, channel, total, discountTotal, customerName, phoneE164, wilayaCode } = row;
    const { communeOns, address, deliveryType, buyerNote, shippingPriceSource, buyerOrdersBefore } = row;
    return {
      ...{ id: row.id, orderId, storeId: String(row.storeId), status, channel, total, discountTotal },
      ...{ customerName, phoneE164, wilayaCode, communeOns, address, deliveryType, buyerNote, shippingPriceSource },
      appliedOffers: [...row.appliedOffers],
      buyerOrdersBefore,
      items: items.map(editItemOf),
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

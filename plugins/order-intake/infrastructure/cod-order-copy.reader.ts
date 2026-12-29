import { type TenantRepository, TenantRepositoryFactory } from '@cod/plugin-tenancy';
import type { DashboardOrderClient, PackedUnits, TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { contentsOf } from '../domain/order-goods';
import type { CodOrderItemKind } from '../domain/rows';
import { CodOrderItemComponentRepository } from './cod-order-item-component.repository';
import { CodOrderItemEntity } from './cod-order-item.entity';
import { CodOrderEntity } from './cod-order.entity';

/** One line of an order to copy: its variant and product, its quantity, and what kind of line it was (#353). */
export interface CodOrderCopyLine {
  readonly variantId: string;
  readonly productId: string | null;
  readonly quantity: number;
  readonly kind: CodOrderItemKind | null;
  readonly contents: readonly PackedUnits[] | null;
}

/** What a duplicate copies of an order (D4110): its buyer, its lines, its number and the total it was placed at. */
export interface CodOrderCopy {
  readonly orderNumber: string | null;
  /** Whole DZD. */
  readonly total: number;
  readonly client: DashboardOrderClient;
  readonly lines: readonly CodOrderCopyLine[];
}

const clientOf = (row: CodOrderEntity): DashboardOrderClient => ({
  name: row.customerName,
  phone: row.phoneE164,
  wilayaCode: row.wilayaCode as DashboardOrderClient['wilayaCode'],
  communeOns: String(row.communeOns),
  address: row.address,
  deliveryType: row.deliveryType === 'stopdesk' ? 'stopdesk' : 'home',
  note: row.buyerNote,
});

/** Reads the order a merchant duplicates from the `cod_order` read model, through `TenantRepository` (ADR 0002). */
@Injectable()
export class CodOrderCopyReader {
  private readonly orders: TenantRepository<CodOrderEntity>;
  private readonly items: TenantRepository<CodOrderItemEntity>;

  constructor(
    repositories: TenantRepositoryFactory,
    private readonly components: CodOrderItemComponentRepository,
  ) {
    this.orders = repositories.for(CodOrderEntity);
    this.items = repositories.for(CodOrderItemEntity);
  }

  /** The business's order `id` with its lines in placement order; null for an unknown or another business's id. */
  async find(scope: TenantScope, id: string): Promise<CodOrderCopy | null> {
    const row = await this.orders.findOne(scope, { id });
    if (row === null) return null;
    const items = await this.items.find(scope, { where: { codOrderId: row.id }, order: { id: 'ASC' } });
    const lines = await this.components.withComponents(scope, items);
    return {
      orderNumber: row.orderNumber,
      total: row.total,
      client: clientOf(row),
      lines: lines.map(({ variantId, productId, quantity, kind, components }) => ({
        ...{ variantId, productId, quantity, kind },
        contents: contentsOf({ quantity, components }),
      })),
    };
  }
}

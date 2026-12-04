import {
  CodOrderCopyReader,
  type DashboardOrderRefusal,
  DashboardOrderRefusedError,
  DashboardOrderPlacer,
} from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ORDER_OPS_ERROR_CODES as C } from '../domain/constants';
import { OrderPlacementRefusedError } from '../domain/errors';
import type {
  MerchantOrder,
  OrderCopy,
  OrderCopyPort,
  OrderPlacerPort,
  OrderTotals,
  PlacedOrder,
} from '../domain/ports/duplicate-order.port';
import { OrderStoreChannels } from './order-store-channels';

/** The order-ops code of each intake refusal: `api/` maps order-ops errors only. */
const CODE_OF_REFUSAL: Readonly<Record<DashboardOrderRefusal, string>> = {
  out_of_stock: C.ORDER_OUT_OF_STOCK,
  delivery_unavailable: C.DELIVERY_UNAVAILABLE,
  race_lost: C.ORDER_CHANGED,
};

/**
 * {@link OrderCopyPort} and {@link OrderPlacerPort} over order intake's copy reader and dashboard placer (D4100,
 * D4110), on the store's channel in the caller's transaction: the quote and the placement must run on the channel whose
 * prices, stock and offers they read.
 */
@Injectable()
export class MerchantOrders implements OrderCopyPort, OrderPlacerPort {
  constructor(
    private readonly copies: CodOrderCopyReader,
    private readonly placer: DashboardOrderPlacer,
    private readonly stores: OrderStoreChannels,
  ) {}

  find(scope: TenantScope, id: string): Promise<OrderCopy | null> {
    return this.copies.find(scope, id);
  }

  async quote(scope: TenantScope, storeId: string, order: MerchantOrder): Promise<OrderTotals> {
    const ctx = await this.stores.onStore(scope, storeId);
    const quote = await this.placer.quote(ctx, { businessId: scope.businessId, storeId }, order);
    return { total: quote.total, shipping: quote.delivery.price, discounts: quote.discountTotal };
  }

  async place(scope: TenantScope, storeId: string, order: MerchantOrder): Promise<PlacedOrder> {
    const ctx = await this.stores.onStore(scope, storeId);
    try {
      return await this.placer.place(ctx, { businessId: scope.businessId, storeId }, order);
    } catch (error: unknown) {
      if (error instanceof DashboardOrderRefusedError)
        throw new OrderPlacementRefusedError(CODE_OF_REFUSAL[error.reason]);
      throw error;
    }
  }
}

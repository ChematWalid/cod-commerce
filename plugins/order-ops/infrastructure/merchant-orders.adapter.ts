import {
  CodOrderCopyReader,
  type DashboardOrderRefusal,
  DashboardOrderRefusedError,
  DashboardOrderPlacer,
} from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { ORDER_OPS_ERROR_CODES as C } from '../domain/constants';
import { OrderPlacementRefusedError, PackRefusedError } from '../domain/errors';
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
export const CODE_OF_REFUSAL: Readonly<Record<DashboardOrderRefusal, string>> = {
  out_of_stock: C.ORDER_OUT_OF_STOCK,
  pack_refused: C.PACK_REFUSED,
  too_many_units: C.TOO_MANY_UNITS,
  too_many_products: C.TOO_MANY_PRODUCTS,
  delivery_unavailable: C.DELIVERY_UNAVAILABLE,
  race_lost: C.ORDER_CHANGED,
  store_unavailable: C.STORE_UNAVAILABLE,
  invalid: C.INVALID_INPUT,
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
    const quote = await refused(() => this.placer.quote(ctx, { businessId: scope.businessId, storeId }, order));
    return {
      total: quote.total,
      shipping: quote.delivery.price,
      discounts: quote.discountTotal,
      unavailableVariantIds: quote.lineProblems.map(({ variantId }) => variantId),
      packProblems: quote.packProblems,
      deliveryPriced: quote.delivery.resolved,
    };
  }

  async place(scope: TenantScope, storeId: string, order: MerchantOrder): Promise<PlacedOrder> {
    const ctx = await this.stores.onStore(scope, storeId);
    return refused(() => this.placer.place(ctx, { businessId: scope.businessId, storeId }, order));
  }
}

/** Runs `work`, answering intake's refusal as order-ops' own (the one translation, D4123). */
async function refused<T>(work: () => Promise<T>): Promise<T> {
  try {
    return await work();
  } catch (error: unknown) {
    if (!(error instanceof DashboardOrderRefusedError)) throw error;
    if (error.reason === 'pack_refused') throw new PackRefusedError(error.packProblems);
    throw new OrderPlacementRefusedError(CODE_OF_REFUSAL[error.reason]);
  }
}

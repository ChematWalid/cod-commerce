import { Injectable } from '@nestjs/common';
import {
  type Order,
  type ProductVariant,
  ProductVariantService,
  type RequestContext,
  StockLevelService,
} from '@vendure/core';
import { OrderBuildRefusedError } from '../../domain/errors';

/** The step name an intake refused for stock carries (rolls back to a 409). */
export const STOCK_STEP = 'stock';

interface VariantDemand {
  readonly variant: ProductVariant;
  readonly quantity: number;
}

/** What the order asks of each variant, summed over its lines. */
function demandOf(order: Order): VariantDemand[] {
  const byVariant = new Map<string, VariantDemand>();
  for (const line of order.lines) {
    const key = String(line.productVariantId);
    const quantity = (byVariant.get(key)?.quantity ?? 0) + line.quantity;
    byVariant.set(key, { variant: line.productVariant, quantity });
  }
  return [...byVariant.values()];
}

/**
 * Re-checks an order's stock under the stock-level row locks, held until commit. Vendure's own check at
 * `ArrangingPayment` reads stock unlocked, and its allocation on the payment caps a shortfall instead of refusing it,
 * so two buyers racing for the last unit would both be placed without this.
 */
@Injectable()
export class SaleableStockCheck {
  constructor(
    private readonly stockLevels: StockLevelService,
    private readonly variants: ProductVariantService,
  ) {}

  /** Refuses the order at the `stock` step when a variant no longer has the units its lines ask for. */
  async assertStillSaleable(ctx: RequestContext, order: Order): Promise<void> {
    const demand = demandOf(order);
    await this.stockLevels.lockStockLevelsForVariants(
      ctx,
      demand.map(({ variant }) => variant.id),
    );
    for (const { variant, quantity } of demand) {
      const saleable = await this.variants.getSaleableStockLevel(ctx, variant, { lockStockLevels: true });
      if (quantity > saleable)
        throw new OrderBuildRefusedError(STOCK_STEP, `variant ${String(variant.id)} has ${String(saleable)} left`);
    }
  }
}

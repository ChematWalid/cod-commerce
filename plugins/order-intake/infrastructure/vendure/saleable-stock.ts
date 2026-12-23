import { compareLockIds } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import {
  type Order,
  type OrderLine,
  type ProductVariant,
  ProductVariantService,
  type RequestContext,
  StockLevelService,
} from '@vendure/core';
import { STOCK_REFUSAL_STEP } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';

/** Units asked of one variant: an order's line, or a part of it. */
export type StockDemandLine = Pick<OrderLine, 'id' | 'productVariantId' | 'productVariant' | 'quantity'>;

/** What is asked of the stock: an order, or some of its units. */
interface StockDemand {
  readonly lines: readonly StockDemandLine[];
}

interface VariantDemand {
  readonly variant: ProductVariant;
  readonly quantity: number;
}

/**
 * What the order asks of each variant, summed over its lines that still hold units (Vendure zeroes cancelled ones), in
 * ascending variant id: the stock rows' one lock order (D4967), whatever the order of the lines.
 */
function demandOf(order: StockDemand): VariantDemand[] {
  const byVariant = new Map<string, VariantDemand>();
  for (const line of order.lines.filter(({ quantity }) => quantity > 0)) {
    const key = String(line.productVariantId);
    const quantity = (byVariant.get(key)?.quantity ?? 0) + line.quantity;
    byVariant.set(key, { variant: line.productVariant, quantity });
  }
  return [...byVariant.entries()].sort(([left], [right]) => compareLockIds(left, right)).map(([, demand]) => demand);
}

/**
 * Re-checks an order's stock under the stock-level row locks, held until commit. Vendure's own check at
 * `ArrangingPayment` reads stock unlocked, and its allocation on the payment caps a shortfall instead of refusing it,
 * so two buyers racing for the last unit would both be placed without this.
 *
 * Transition-scoped use only: it takes pessimistic stock-level locks in the caller's transaction, so call it from
 * placement or an order-process hook (`onTransitionStart`), never from a read or a long-running job.
 */
@Injectable()
export class SaleableStockCheck {
  constructor(
    private readonly stockLevels: StockLevelService,
    private readonly variants: ProductVariantService,
  ) {}

  /** Refuses the order at the `stock` step when a variant no longer has the units its lines ask for. */
  async assertStillSaleable(ctx: RequestContext, order: Order): Promise<void> {
    const short = await this.firstShortfall(ctx, order);
    if (short !== null) throw new OrderBuildRefusedError(STOCK_REFUSAL_STEP, short);
  }

  /** True when every variant still has the units the lines ask for; order-ops' restore and dispatch checks (D4112). */
  async isSaleable(ctx: RequestContext, order: StockDemand): Promise<boolean> {
    return (await this.firstShortfall(ctx, order)) === null;
  }

  /**
   * True when the shelf has every unit the order sells, summed per variant: Vendure's own fulfilment check reads one
   * line at a time, so two lines of a variant could sell more than there is (#635).
   */
  async isOnShelf(ctx: RequestContext, order: StockDemand): Promise<boolean> {
    const demand = demandOf(order);
    await this.lockDemand(ctx, demand);
    for (const { variant, quantity } of demand) {
      if (quantity > (await this.variants.getFulfillableStockLevel(ctx, variant))) return false;
    }
    return true;
  }

  /**
   * Locks the stock rows of the variants the order's held lines use, in ascending variant id (D4967), until commit: a
   * release takes them so before Vendure moves the units.
   */
  async lockStockOf(ctx: RequestContext, order: Order): Promise<void> {
    await this.lockDemand(ctx, demandOf(order));
  }

  private async lockDemand(ctx: RequestContext, demand: readonly VariantDemand[]): Promise<void> {
    await this.stockLevels.lockStockLevelsForVariants(
      ctx,
      demand.map(({ variant }) => variant.id),
    );
  }

  /** The first variant short of the order's demand, described, or null when none is. */
  private async firstShortfall(ctx: RequestContext, order: StockDemand): Promise<string | null> {
    const demand = demandOf(order);
    await this.lockDemand(ctx, demand);
    for (const { variant, quantity } of demand) {
      const saleable = await this.variants.getSaleableStockLevel(ctx, variant, { lockStockLevels: true });
      if (quantity > saleable) return `variant ${String(variant.id)} has ${String(saleable)} left`;
    }
    return null;
  }
}

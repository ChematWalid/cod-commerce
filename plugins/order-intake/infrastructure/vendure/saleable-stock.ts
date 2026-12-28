import { compareLockIds } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import {
  type ID,
  type Order,
  type OrderLine,
  type ProductVariant,
  ProductVariantService,
  type RequestContext,
  StockLevelService,
} from '@vendure/core';
import { STOCK_REFUSAL_STEP } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';

export type StockDemandLine = Pick<OrderLine, 'id' | 'productVariantId' | 'productVariant' | 'quantity'>;

interface StockDemand {
  readonly lines: readonly StockDemandLine[];
}

export interface StockShortage {
  readonly variantId: ID;
  readonly units: number;
  readonly takesOrdersWhenOut: boolean;
}

interface VariantDemand {
  readonly variant: ProductVariant;
  readonly quantity: number;
}

function demandOf(order: StockDemand): VariantDemand[] {
  const byVariant = new Map<string, VariantDemand>();
  for (const line of order.lines.filter(({ quantity }) => quantity > 0)) {
    const key = String(line.productVariantId);
    const quantity = (byVariant.get(key)?.quantity ?? 0) + line.quantity;
    byVariant.set(key, { variant: line.productVariant, quantity });
  }
  return [...byVariant.entries()].sort(([left], [right]) => compareLockIds(left, right)).map(([, demand]) => demand);
}

/** Checks an order's units against the stock, whose rows it locks until the caller's transaction ends. */
@Injectable()
export class SaleableStockCheck {
  constructor(
    private readonly stockLevels: StockLevelService,
    private readonly variants: ProductVariantService,
  ) {}

  async assertStillSaleable(ctx: RequestContext, order: Order): Promise<void> {
    const short = await this.firstShortfall(ctx, order);
    if (short !== null) throw new OrderBuildRefusedError(STOCK_REFUSAL_STEP, short);
  }

  async isSaleable(ctx: RequestContext, order: StockDemand): Promise<boolean> {
    return (await this.firstShortfall(ctx, order)) === null;
  }

  async shortagesOf(ctx: RequestContext, order: StockDemand, unheld: StockDemand): Promise<StockShortage[]> {
    const demand = demandOf(order);
    await this.lockDemand(ctx, demand);
    const unheldUnits = new Map(demandOf(unheld).map(({ variant, quantity }) => [String(variant.id), quantity]));
    const shortages: StockShortage[] = [];
    for (const { variant, quantity } of demand) {
      const missingFromShelf = quantity - (await this.variants.getFulfillableStockLevel(ctx, variant));
      const missingFromFree = await this.missingFromFree(ctx, variant, unheldUnits.get(String(variant.id)) ?? 0);
      const units = Math.max(missingFromShelf, missingFromFree);
      if (units <= 0) continue;
      shortages.push({ variantId: variant.id, units, takesOrdersWhenOut: await this.takesOrdersWhenOut(ctx, variant) });
    }
    return shortages;
  }

  async lockStockOf(ctx: RequestContext, order: Order): Promise<void> {
    await this.lockDemand(ctx, demandOf(order));
  }

  private async lockDemand(ctx: RequestContext, demand: readonly VariantDemand[]): Promise<void> {
    await this.stockLevels.lockStockLevelsForVariants(
      ctx,
      demand.map(({ variant }) => variant.id),
    );
  }

  private async missingFromFree(ctx: RequestContext, variant: ProductVariant, unheldUnits: number): Promise<number> {
    if (unheldUnits === 0) return 0;
    return unheldUnits - (await this.variants.getSaleableStockLevel(ctx, variant, { lockStockLevels: true }));
  }

  private async takesOrdersWhenOut(ctx: RequestContext, variant: ProductVariant): Promise<boolean> {
    const { stockOnHand, stockAllocated } = await this.stockLevels.getAvailableStock(ctx, variant.id);
    const saleable = await this.variants.getSaleableStockLevel(ctx, variant, { lockStockLevels: true });
    return saleable > stockOnHand - stockAllocated;
  }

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

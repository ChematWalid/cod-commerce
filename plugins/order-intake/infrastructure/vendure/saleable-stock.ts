import { Injectable } from '@nestjs/common';
import {
  type ID,
  type ProductVariant,
  ProductVariantService,
  type RequestContext,
  StockLevelService,
} from '@vendure/core';
import { STOCK_REFUSAL_STEP } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';
import { type OrderUnits, stockUnitsOf } from '../../domain/stock-units';
import { StockRowLocks } from './stock-row-locks';

export interface StockShortage {
  readonly variantId: ID;
  readonly units: number;
  readonly takesOrdersWhenOut: boolean;
}

interface VariantDemand {
  readonly variant: ProductVariant;
  readonly quantity: number;
}

/** Checks an order's units against the stock, whose rows it locks until the caller's transaction ends. */
@Injectable()
export class SaleableStockCheck {
  constructor(
    private readonly rows: StockRowLocks,
    private readonly stockLevels: StockLevelService,
    private readonly variants: ProductVariantService,
  ) {}

  async assertStillSaleable(ctx: RequestContext, order: OrderUnits): Promise<void> {
    const short = await this.firstShortfall(ctx, order);
    if (short !== null) throw new OrderBuildRefusedError(STOCK_REFUSAL_STEP, short);
  }

  async isSaleable(ctx: RequestContext, order: OrderUnits): Promise<boolean> {
    return (await this.firstShortfall(ctx, order)) === null;
  }

  async shortagesOf(ctx: RequestContext, order: OrderUnits, unheld: OrderUnits): Promise<StockShortage[]> {
    const demand = await this.lockedDemandOf(ctx, order);
    const unheldUnits = stockUnitsOf(unheld);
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

  async lockStockOf(ctx: RequestContext, order: OrderUnits): Promise<void> {
    await this.rows.lockForOrder(ctx, stockUnitsOf(order).keys());
  }

  private async lockedDemandOf(ctx: RequestContext, order: OrderUnits): Promise<VariantDemand[]> {
    const units = stockUnitsOf(order);
    const variants = await this.rows.lockForOrder(ctx, units.keys());
    return [...units].map(([variantId, quantity]) => {
      const variant = variants.get(variantId);
      if (variant === undefined) throw new Error(`variant ${variantId} of the order is gone`);
      return { variant, quantity };
    });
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

  private async firstShortfall(ctx: RequestContext, order: OrderUnits): Promise<string | null> {
    const demand = await this.lockedDemandOf(ctx, order);
    for (const { variant, quantity } of demand) {
      const saleable = await this.variants.getSaleableStockLevel(ctx, variant, { lockStockLevels: true });
      if (quantity > saleable) return `variant ${String(variant.id)} has ${String(saleable)} left`;
    }
    return null;
  }
}

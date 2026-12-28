import { Injectable } from '@nestjs/common';
import { type ID, type ProductVariant, ProductVariantService, type RequestContext } from '@vendure/core';
import { STOCK_REFUSAL_STEP } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';
import { type OrderUnits, stockUnitsOf } from '../../domain/stock-units';
import { StockRowLocks } from './stock-row-locks';
import { VariantStockRules } from './variant-stock-rules';

export interface StockShortage {
  readonly variantId: ID;
  readonly units: number;
  readonly takesOrdersWhenOut: boolean;
}

interface SaleToCheck {
  readonly order: OrderUnits;
  readonly unheld: OrderUnits;
  readonly variants: ReadonlyMap<string, ProductVariant>;
}

interface VariantDemand {
  readonly variant: ProductVariant;
  readonly quantity: number;
}

function demandOf(order: OrderUnits, variants: ReadonlyMap<string, ProductVariant>): VariantDemand[] {
  return [...stockUnitsOf(order)].map(([variantId, quantity]) => {
    const variant = variants.get(variantId);
    if (variant === undefined) throw new Error(`variant ${variantId} of the order is gone`);
    return { variant, quantity };
  });
}

/** Checks an order's units against the stock, whose rows it locks until the caller's transaction ends. */
@Injectable()
export class SaleableStockCheck {
  constructor(
    private readonly rows: StockRowLocks,
    private readonly variants: ProductVariantService,
    private readonly rules: VariantStockRules,
  ) {}

  async assertStillSaleable(ctx: RequestContext, order: OrderUnits): Promise<void> {
    const short = await this.firstShortfall(ctx, order);
    if (short !== null) throw new OrderBuildRefusedError(STOCK_REFUSAL_STEP, short);
  }

  async isSaleable(ctx: RequestContext, order: OrderUnits): Promise<boolean> {
    return (await this.firstShortfall(ctx, order)) === null;
  }

  async shortagesOf(ctx: RequestContext, { order, unheld, variants }: SaleToCheck): Promise<StockShortage[]> {
    const unheldUnits = stockUnitsOf(unheld);
    const shortages: StockShortage[] = [];
    for (const { variant, quantity } of demandOf(order, variants)) {
      const missingFromShelf = quantity - (await this.variants.getFulfillableStockLevel(ctx, variant));
      const missingFromFree = await this.missingFromFree(ctx, variant, unheldUnits.get(String(variant.id)) ?? 0);
      const units = Math.max(missingFromShelf, missingFromFree);
      if (units <= 0) continue;
      shortages.push({
        variantId: variant.id,
        units,
        takesOrdersWhenOut: await this.rules.takesOrdersWhenOut(ctx, variant),
      });
    }
    return shortages;
  }

  lockStockOf(ctx: RequestContext, order: OrderUnits): Promise<ReadonlyMap<string, ProductVariant>> {
    return this.rows.lockForOrder(ctx, stockUnitsOf(order).keys());
  }

  private async missingFromFree(ctx: RequestContext, variant: ProductVariant, unheldUnits: number): Promise<number> {
    if (unheldUnits === 0) return 0;
    return unheldUnits - (await this.variants.getSaleableStockLevel(ctx, variant, { lockStockLevels: true }));
  }

  private async firstShortfall(ctx: RequestContext, order: OrderUnits): Promise<string | null> {
    for (const { variant, quantity } of demandOf(order, await this.lockStockOf(ctx, order))) {
      const saleable = await this.variants.getSaleableStockLevel(ctx, variant, { lockStockLevels: true });
      if (quantity > saleable) return `variant ${String(variant.id)} has ${String(saleable)} left`;
    }
    return null;
  }
}

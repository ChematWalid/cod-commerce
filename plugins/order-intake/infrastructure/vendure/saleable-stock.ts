import { Injectable } from '@nestjs/common';
import { type ID, type ProductVariant, ProductVariantService, type RequestContext } from '@vendure/core';
import { STOCK_REFUSAL_STEP } from '../../domain/constants';
import { OrderBuildRefusedError } from '../../domain/errors';
import { unitsMissingToLeave } from '../../domain/stock-shortage';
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

function firstRemoved(demand: readonly VariantDemand[]): string | null {
  const removed = demand.find(({ variant }) => variant.deletedAt !== null);
  return removed === undefined ? null : `variant ${String(removed.variant.id)} was removed`;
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
    const demand = await this.lockedDemandOf(ctx, order);
    const problem = firstRemoved(demand) ?? (await this.firstShortfall(ctx, demand));
    if (problem !== null) throw new OrderBuildRefusedError(STOCK_REFUSAL_STEP, problem);
  }

  async isSaleable(ctx: RequestContext, order: OrderUnits): Promise<boolean> {
    return (await this.firstShortfall(ctx, await this.lockedDemandOf(ctx, order))) === null;
  }

  async shortagesOf(ctx: RequestContext, { order, unheld, variants }: SaleToCheck): Promise<StockShortage[]> {
    const unheldUnits = stockUnitsOf(unheld);
    const shortages: StockShortage[] = [];
    for (const { variant, quantity } of demandOf(order, variants)) {
      const units = unitsMissingToLeave({
        needed: quantity,
        unheld: unheldUnits.get(String(variant.id)) ?? 0,
        onShelf: await this.variants.getFulfillableStockLevel(ctx, variant),
        sellable: await this.sellableOf(ctx, variant),
      });
      if (units === 0) continue;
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

  private sellableOf(ctx: RequestContext, variant: ProductVariant): Promise<number> {
    return this.variants.getSaleableStockLevel(ctx, variant, { lockStockLevels: true });
  }

  private async lockedDemandOf(ctx: RequestContext, order: OrderUnits): Promise<readonly VariantDemand[]> {
    return demandOf(order, await this.lockStockOf(ctx, order));
  }

  private async firstShortfall(ctx: RequestContext, demand: readonly VariantDemand[]): Promise<string | null> {
    for (const { variant, quantity } of demand) {
      const saleable = await this.sellableOf(ctx, variant);
      if (quantity > saleable) return `variant ${String(variant.id)} has ${String(saleable)} left`;
    }
    return null;
  }
}

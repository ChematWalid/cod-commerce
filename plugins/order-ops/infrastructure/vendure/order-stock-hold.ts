import { heldUnitsOfLines, type OrderUnits, SaleableStockCheck, type StockShortage } from '@cod/plugin-order-intake';
import { Injectable } from '@nestjs/common';
import {
  type ID,
  type Order,
  type OrderLine,
  type ProductVariant,
  type RequestContext,
  StockLevelService,
  StockMovementService,
  TransactionalConnection,
} from '@vendure/core';

type UnheldLine = Pick<OrderLine, 'id' | 'productVariantId' | 'quantity'>;

interface ShelfLoan {
  readonly variantId: ID;
  readonly locationId: ID;
  readonly units: number;
}

export interface LockedSale {
  readonly order: Order;
  readonly variants: ReadonlyMap<string, ProductVariant>;
  readonly isAtCarrier: boolean;
  readonly isShortAtOrigin: () => Promise<boolean>;
}

@Injectable()
export class OrderStockHold {
  constructor(
    private readonly saleable: SaleableStockCheck,
    private readonly stock: StockMovementService,
    private readonly connection: TransactionalConnection,
    private readonly stockLevels: StockLevelService,
  ) {}

  lock(ctx: RequestContext, order: Order): Promise<ReadonlyMap<string, ProductVariant>> {
    return this.saleable.lockStockOf(ctx, order);
  }

  async sellHeld<T>(
    ctx: RequestContext,
    { order, variants, isAtCarrier, isShortAtOrigin }: LockedSale,
    sell: () => Promise<T>,
  ): Promise<T | 'stockShort' | 'locationShort'> {
    const unheld = await this.unheldLinesOf(ctx, order);
    const shortages = await this.saleable.shortagesOf(ctx, { order, unheld: { lines: unheld }, variants });
    const mayOversell = isAtCarrier || shortages.every(({ takesOrdersWhenOut }) => takesOrdersWhenOut);
    if (!mayOversell) return 'stockShort';
    if (await isShortAtOrigin()) return 'locationShort';
    return this.onLoan(ctx, shortages, async () => {
      await this.hold(ctx, unheld);
      return sell();
    });
  }

  async withUnitsAtHand<T>(
    ctx: RequestContext,
    units: OrderUnits,
    work: (shortages: readonly StockShortage[]) => Promise<T>,
  ): Promise<T> {
    const variants = await this.saleable.lockStockOf(ctx, units);
    const shortages = await this.saleable.shortagesOf(ctx, { order: units, unheld: units, variants });
    return this.onLoan(ctx, shortages, () => work(shortages));
  }

  private async onLoan<T>(
    ctx: RequestContext,
    shortages: readonly StockShortage[],
    work: () => Promise<T>,
  ): Promise<T> {
    const loans = await this.loansFor(ctx, shortages);
    await this.lendToShelf(ctx, loans);
    const done = await work();
    await this.takeBackFromShelf(ctx, loans);
    return done;
  }

  private async unheldLinesOf(ctx: RequestContext, order: Order): Promise<UnheldLine[]> {
    const held = await heldUnitsOfLines(
      this.connection,
      ctx,
      order.lines.map(({ id }) => id),
    );
    return order.lines
      .map(({ id, productVariantId, quantity }) => ({
        id,
        productVariantId,
        quantity: quantity - (held.get(String(id)) ?? 0),
      }))
      .filter(({ quantity }) => quantity > 0);
  }

  private async hold(ctx: RequestContext, lines: readonly UnheldLine[]): Promise<void> {
    if (lines.length === 0) return;
    await this.stock.createAllocationsForOrderLines(
      ctx,
      lines.map(({ id, quantity }) => ({ orderLineId: id, quantity })),
    );
  }

  private async loansFor(ctx: RequestContext, shortages: readonly StockShortage[]): Promise<ShelfLoan[]> {
    const loans: ShelfLoan[] = [];
    for (const { variantId, units } of shortages) {
      loans.push({ variantId, locationId: await this.onlyLocationOf(ctx, variantId), units });
    }
    return loans;
  }

  private async onlyLocationOf(ctx: RequestContext, variantId: ID): Promise<ID> {
    const levels = await this.stockLevels.getLockedStockLevelsForVariant(ctx, variantId);
    const [level] = levels;
    if (level === undefined || levels.length > 1) {
      throw new Error(`variant ${String(variantId)} has ${String(levels.length)} stock levels, not one`);
    }
    return level.stockLocationId;
  }

  private async lendToShelf(ctx: RequestContext, loans: readonly ShelfLoan[]): Promise<void> {
    for (const { variantId, locationId, units } of loans) {
      await this.stockLevels.updateStockOnHandForLocation(ctx, variantId, locationId, units);
    }
  }

  private async takeBackFromShelf(ctx: RequestContext, loans: readonly ShelfLoan[]): Promise<void> {
    for (const { variantId, locationId, units } of loans) {
      await this.stockLevels.updateStockOnHandForLocation(ctx, variantId, locationId, -units);
    }
  }
}

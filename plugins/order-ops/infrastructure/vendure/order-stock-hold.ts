import { SaleableStockCheck, type StockDemandLine } from '@cod/plugin-order-intake';
import { Injectable } from '@nestjs/common';
import { type Order, type RequestContext, StockMovementService, TransactionalConnection } from '@vendure/core';
import { allocatedUnitsOf } from './vendure-order-rows';

/**
 * The units an order holds before a dispatch sells them. Vendure's own check reads the shelf only, never who the units
 * are for, and it caps an allocation at what is free: an order undispatched after a recount may hold fewer units than
 * its lines ask for, and selling those lines would take the units another order holds (#635).
 */
@Injectable()
export class OrderStockHold {
  constructor(
    private readonly saleable: SaleableStockCheck,
    private readonly stock: StockMovementService,
    private readonly connection: TransactionalConnection,
  ) {}

  /** Locks the stock rows of the order's lines until commit, in the shared order (D4967). */
  lock(ctx: RequestContext, order: Order): Promise<void> {
    return this.saleable.lockStockOf(ctx, order);
  }

  /**
   * Locks the stock, then allocates the units the lines ask for and do not hold; false, with nothing written, when they
   * are not free or the shelf cannot cover the whole sale.
   */
  async holdAll(ctx: RequestContext, order: Order): Promise<boolean> {
    await this.lock(ctx, order);
    if (!(await this.saleable.isOnShelf(ctx, order))) return false;
    const missing: StockDemandLine[] = [];
    for (const line of order.lines) {
      const quantity = line.quantity - (await allocatedUnitsOf(this.connection, ctx, line));
      const { id, productVariantId, productVariant } = line;
      if (quantity > 0) missing.push({ id, productVariantId, productVariant, quantity });
    }
    if (missing.length === 0) return true;
    if (!(await this.saleable.isSaleable(ctx, { lines: missing }))) return false;
    await this.stock.createAllocationsForOrderLines(
      ctx,
      missing.map(({ id, quantity }) => ({ orderLineId: id, quantity })),
    );
    return true;
  }
}

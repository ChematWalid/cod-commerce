import { compareLockIds } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import {
  ProductVariant,
  type RequestContext,
  StockLevel,
  StockLevelService,
  TransactionalConnection,
} from '@vendure/core';
import { VariantStockRules } from './variant-stock-rules';

const VARIANT_STOCK_QUEUE = 6102;
const JOIN_AS_ORDER_SQL = `SELECT pg_advisory_xact_lock_shared(${String(VARIANT_STOCK_QUEUE)}, $1::int)`;
export const JOIN_AS_COUNTING_SQL = `SELECT pg_advisory_xact_lock(${String(VARIANT_STOCK_QUEUE)}, $1::int)`;

const ADD_MISSING_LEVEL_SQL = `
  INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand", "stockAllocated")
  SELECT variant.id, location.id, 0, 0 FROM product_variant variant CROSS JOIN stock_location location
  WHERE variant.id = $1::int AND NOT EXISTS (SELECT 1 FROM stock_level WHERE "productVariantId" = variant.id)
  ON CONFLICT DO NOTHING`;

type LockedVariants = ReadonlyMap<string, ProductVariant>;

/** One queue per variant until the transaction ends: orders share a place in it, starting or stopping counting has its own. */
@Injectable()
export class StockRowLocks {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly stockLevels: StockLevelService,
    private readonly rules: VariantStockRules,
  ) {}

  async lockForOrder(ctx: RequestContext, variantIds: Iterable<string>): Promise<LockedVariants> {
    return this.inLockOrder(variantIds, async (id) => {
      await this.run(ctx, JOIN_AS_ORDER_SQL, id);
      const variant = await this.currentVariant(ctx, id);
      if (variant !== null && (await this.rules.isCounted(ctx, variant))) await this.lockRow(ctx, id);
      return variant;
    });
  }

  async lockForCounting(ctx: RequestContext, variantIds: Iterable<string>): Promise<LockedVariants> {
    return this.inLockOrder(variantIds, async (id) => {
      await this.run(ctx, JOIN_AS_COUNTING_SQL, id);
      await this.run(ctx, ADD_MISSING_LEVEL_SQL, id);
      await this.lockRow(ctx, id);
      return this.currentVariant(ctx, id);
    });
  }

  private async inLockOrder(
    variantIds: Iterable<string>,
    lock: (variantId: string) => Promise<ProductVariant | null>,
  ): Promise<LockedVariants> {
    const locked = new Map<string, ProductVariant>();
    for (const id of [...new Set(variantIds)].sort(compareLockIds)) {
      const variant = await lock(id);
      if (variant !== null) locked.set(id, variant);
    }
    return locked;
  }

  private async run(ctx: RequestContext, statement: string, variantId: string): Promise<void> {
    await this.connection.getRepository(ctx, StockLevel).query(statement, [variantId]);
  }

  private lockRow(ctx: RequestContext, variantId: string): Promise<void> {
    return this.stockLevels.lockStockLevelsForVariants(ctx, [variantId], { includeUntrackedVariants: true });
  }

  private currentVariant(ctx: RequestContext, variantId: string): Promise<ProductVariant | null> {
    return this.connection
      .getRepository(ctx, ProductVariant)
      .findOne({ where: { id: variantId }, loadEagerRelations: false });
  }
}

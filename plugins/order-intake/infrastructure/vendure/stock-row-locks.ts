import { compareLockIds } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import {
  ProductVariant,
  ProductVariantService,
  type RequestContext,
  StockLevel,
  StockLevelService,
  TransactionalConnection,
} from '@vendure/core';
import { In } from 'typeorm';

const SALEABLE_LEVEL_OF_AN_UNCOUNTED_VARIANT = Number.MAX_SAFE_INTEGER;

const ADD_MISSING_LEVEL_SQL = `
  INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand", "stockAllocated")
  SELECT variant.id, location.id, 0, 0 FROM product_variant variant CROSS JOIN stock_location location
  WHERE variant.id = $1::int AND NOT EXISTS (SELECT 1 FROM stock_level WHERE "productVariantId" = variant.id)
  ON CONFLICT DO NOTHING`;

/** Locks variants' stock rows until the transaction ends: orders of an uncounted variant share its row. */
@Injectable()
export class StockRowLocks {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly stockLevels: StockLevelService,
    private readonly variants: ProductVariantService,
  ) {}

  async lockForOrder(ctx: RequestContext, variantIds: Iterable<string>): Promise<ReadonlyMap<string, ProductVariant>> {
    return this.inLockOrder(ctx, variantIds, async (id) => {
      const isShared = !(await this.isCounted(ctx, id)) && (await this.shareWhileUncounted(ctx, id));
      if (!isShared) await this.lockInFull(ctx, id);
    });
  }

  async lockForCounting(
    ctx: RequestContext,
    variantIds: Iterable<string>,
  ): Promise<ReadonlyMap<string, ProductVariant>> {
    return this.inLockOrder(ctx, variantIds, (id) => this.lockInFull(ctx, id));
  }

  private async inLockOrder(
    ctx: RequestContext,
    variantIds: Iterable<string>,
    lockLevel: (variantId: string) => Promise<void>,
  ): Promise<ReadonlyMap<string, ProductVariant>> {
    const ids = [...new Set(variantIds)].sort(compareLockIds);
    for (const id of ids) {
      await this.addMissingLevel(ctx, id);
      await lockLevel(id);
    }
    return this.currentVariants(ctx, ids);
  }

  private async addMissingLevel(ctx: RequestContext, variantId: string): Promise<void> {
    await this.connection.getRepository(ctx, StockLevel).query(ADD_MISSING_LEVEL_SQL, [variantId]);
  }

  private async isCounted(ctx: RequestContext, variantId: string): Promise<boolean> {
    const variant = (await this.currentVariants(ctx, [variantId])).get(variantId);
    if (variant === undefined) return false;
    return (await this.variants.getSaleableStockLevel(ctx, variant)) !== SALEABLE_LEVEL_OF_AN_UNCOUNTED_VARIANT;
  }

  private async shareWhileUncounted(ctx: RequestContext, variantId: string): Promise<boolean> {
    const levels = this.connection.getRepository(ctx, StockLevel);
    await levels.query('SAVEPOINT shared_stock_lock');
    await this.lockShared(ctx, variantId);
    const countingStarted = await this.isCounted(ctx, variantId);
    await levels.query(`${countingStarted ? 'ROLLBACK TO' : 'RELEASE'} SAVEPOINT shared_stock_lock`);
    return !countingStarted;
  }

  private lockInFull(ctx: RequestContext, variantId: string): Promise<void> {
    return this.stockLevels.lockStockLevelsForVariants(ctx, [variantId], { includeUntrackedVariants: true });
  }

  private async lockShared(ctx: RequestContext, variantId: string): Promise<void> {
    await this.connection
      .getRepository(ctx, StockLevel)
      .createQueryBuilder('level')
      .select('level.id')
      .setLock('pessimistic_read')
      .where('level.productVariantId = :variantId', { variantId })
      .orderBy('level.id', 'ASC')
      .getMany();
  }

  private async currentVariants(
    ctx: RequestContext,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, ProductVariant>> {
    const variants = await this.connection
      .getRepository(ctx, ProductVariant)
      .find({ where: { id: In([...ids]) }, loadEagerRelations: false });
    return new Map(variants.map((variant) => [String(variant.id), variant]));
  }
}

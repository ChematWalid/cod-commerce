import { compareLockIds } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import {
  ProductVariant,
  type RequestContext,
  StockLevel,
  StockLevelService,
  TransactionalConnection,
} from '@vendure/core';
import { In } from 'typeorm';

const ADD_MISSING_LEVEL_SQL = `
  INSERT INTO stock_level ("productVariantId", "stockLocationId", "stockOnHand", "stockAllocated")
  SELECT $1::int, location.id, 0, 0 FROM stock_location location
  WHERE NOT EXISTS (SELECT 1 FROM stock_level WHERE "productVariantId" = $1::int)
  ON CONFLICT DO NOTHING`;

/** Locks variants' stock rows until the transaction ends: orders of an uncounted variant share its row. */
@Injectable()
export class StockRowLocks {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly stockLevels: StockLevelService,
  ) {}

  async lockForOrder(ctx: RequestContext, variantIds: Iterable<string>): Promise<ReadonlyMap<string, ProductVariant>> {
    return this.inLockOrder(ctx, variantIds, async (id) => {
      await this.lockInFullIfCounted(ctx, id);
      await this.lockShared(ctx, id);
      await this.lockInFullIfCounted(ctx, id);
    });
  }

  async lockForCounting(
    ctx: RequestContext,
    variantIds: Iterable<string>,
  ): Promise<ReadonlyMap<string, ProductVariant>> {
    return this.inLockOrder(ctx, variantIds, (id) =>
      this.stockLevels.lockStockLevelsForVariants(ctx, [id], { includeUntrackedVariants: true }),
    );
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

  private async lockInFullIfCounted(ctx: RequestContext, variantId: string): Promise<void> {
    await this.stockLevels.lockStockLevelsForVariants(ctx, [variantId]);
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

import { StockRowLocks, VariantStockRules } from '@cod/plugin-order-intake';
import { engineIdOf, type TenantScope, UNFINISHED_ORDER_STATES } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { GlobalFlag } from '@vendure/common/lib/generated-types';
import { ProductVariant, ProductVariantService, StockLevel, TransactionalConnection } from '@vendure/core';
import { In } from 'typeorm';
import { totalAfter } from '../domain/movement';
import type { ShelfVariant } from '../domain/ports/movement-recorder.port';
import type { VariantTerms, VariantTermsReader } from '../domain/ports/placed-moves.port';
import type { CountedShelf, StockLevels } from '../domain/ports/stock-desk.port';
import type { SellableChange } from '../domain/sellable';
import { openHoldsSql } from './open-holds.sql';
import { contextOf } from './scope-context';

const OPEN_HOLDS_OF_VARIANT_SQL = openHoldsSql('line."productVariantId" = $3');

@Injectable()
export class VendureShelf implements CountedShelf, VariantTermsReader {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly variants: ProductVariantService,
    private readonly locks: StockRowLocks,
    private readonly rules: VariantStockRules,
  ) {}

  async lock(scope: TenantScope, variantIds: readonly string[]): Promise<ReadonlySet<string>> {
    const ctx = contextOf(scope);
    const counted = new Set<string>();
    for (const [variantId, variant] of await this.locks.lockForCounting(ctx, variantIds)) {
      if (await this.rules.isCounted(ctx, variant)) counted.add(variantId);
    }
    return counted;
  }

  async countedAmong(scope: TenantScope, variantIds: readonly string[]): Promise<ReadonlySet<string>> {
    const ctx = contextOf(scope);
    const variants = await this.connection.getRepository(ctx, ProductVariant).find({
      where: { id: In([...variantIds]) },
      select: { id: true, trackInventory: true },
      loadEagerRelations: false,
    });
    const counted = new Set<string>();
    for (const variant of variants) {
      if (await this.rules.isCounted(ctx, variant)) counted.add(String(variant.id));
    }
    return counted;
  }

  async startCounting(scope: TenantScope, variantId: string): Promise<void> {
    const ctx = contextOf(scope);
    const levels = this.connection.getRepository(ctx, StockLevel);
    const [owed] = await levels.query<{ units: number }[]>(OPEN_HOLDS_OF_VARIANT_SQL, [
      scope.businessId,
      UNFINISHED_ORDER_STATES,
      variantId,
    ]);
    await levels.update({ productVariantId: variantId }, { stockOnHand: 0, stockAllocated: owed?.units ?? 0 });
    await this.variants.update(ctx, [{ id: engineIdOf(variantId), trackInventory: GlobalFlag.TRUE }]);
  }

  async stopCounting(scope: TenantScope, variantId: string): Promise<void> {
    await this.variants.update(contextOf(scope), [{ id: engineIdOf(variantId), trackInventory: GlobalFlag.FALSE }]);
  }

  async levelsOf(scope: TenantScope, variantIds: readonly string[]): Promise<ReadonlyMap<string, StockLevels>> {
    const levels = await this.connection
      .getRepository(contextOf(scope), StockLevel)
      .find({ where: { productVariantId: In([...variantIds]) } });
    return new Map(
      levels.map(({ productVariantId, stockOnHand, stockAllocated }) => [
        String(productVariantId),
        { onHand: stockOnHand, allocated: stockAllocated },
      ]),
    );
  }

  async variantOf(scope: TenantScope, variantId: string): Promise<ShelfVariant | null> {
    const ctx = contextOf(scope);
    const variant = await this.connection.getRepository(ctx, ProductVariant).findOne({
      where: { id: variantId },
      select: { id: true, productId: true, trackInventory: true },
      loadEagerRelations: false,
    });
    if (variant === null) return null;
    return { productId: String(variant.productId), isCounted: await this.rules.isCounted(ctx, variant) };
  }

  async termsOf(scope: TenantScope, variantIds: readonly string[]): Promise<ReadonlyMap<string, VariantTerms>> {
    const ctx = contextOf(scope);
    const variants = await this.connection.getRepository(ctx, ProductVariant).find({
      where: { id: In([...variantIds]) },
      select: { id: true, trackInventory: true, useGlobalOutOfStockThreshold: true, outOfStockThreshold: true },
      loadEagerRelations: false,
    });
    const terms = new Map<string, VariantTerms>();
    for (const variant of variants) {
      const isCounted = await this.rules.isCounted(ctx, variant);
      terms.set(String(variant.id), { isCounted, sellsWhenOut: await this.rules.takesOrdersWhenOut(ctx, variant) });
    }
    return terms;
  }

  async change(scope: TenantScope, variantId: string, change: number): Promise<SellableChange> {
    const levels = this.connection.getRepository(contextOf(scope), StockLevel);
    const { stockOnHand, stockAllocated } = await levels.findOneByOrFail({ productVariantId: variantId });
    totalAfter(stockOnHand, change);
    const { affected } = await levels.increment({ productVariantId: variantId }, 'stockOnHand', change);
    if (affected !== 1) throw new Error(`variant ${variantId} has ${String(affected)} stock rows`);
    const before = stockOnHand - stockAllocated;
    return { before, after: before + change };
  }
}

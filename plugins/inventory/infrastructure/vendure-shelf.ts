import { StockRowLocks } from '@cod/plugin-order-intake';
import type { TenantScope } from '@cod/shared';
import { Injectable } from '@nestjs/common';
import { GlobalFlag } from '@vendure/common/lib/generated-types';
import { ProductVariant, ProductVariantService, StockLevel, TransactionalConnection } from '@vendure/core';
import { In } from 'typeorm';
import type { ShelfVariant } from '../domain/ports/movement-recorder.port';
import type { CountedShelf, StockLevels } from '../domain/ports/stock-desk.port';
import { contextOf } from './scope-context';

const HELD_BY_ORDER_LINES_SQL = `
  SELECT COALESCE(sum(line.held), 0)::int AS held FROM (
    SELECT GREATEST(0, sum(CASE type WHEN 'RELEASE' THEN -quantity ELSE quantity END)) AS held
    FROM stock_movement
    WHERE "productVariantId" = $1 AND type IN ('ALLOCATION', 'RELEASE', 'SALE') AND "orderLineId" IS NOT NULL
    GROUP BY "orderLineId"
  ) line`;

const isCounted = ({ trackInventory }: ProductVariant): boolean => trackInventory === GlobalFlag.TRUE;

@Injectable()
export class VendureShelf implements CountedShelf {
  constructor(
    private readonly connection: TransactionalConnection,
    private readonly variants: ProductVariantService,
    private readonly locks: StockRowLocks,
  ) {}

  async lock(scope: TenantScope, variantIds: readonly string[]): Promise<ReadonlySet<string>> {
    const locked = await this.locks.lockForCounting(contextOf(scope), variantIds);
    return new Set([...locked].filter(([, variant]) => isCounted(variant)).map(([variantId]) => variantId));
  }

  async startCounting(scope: TenantScope, variantId: string): Promise<void> {
    const ctx = contextOf(scope);
    const levels = this.connection.getRepository(ctx, StockLevel);
    const [orders] = await levels.query<{ held: number }[]>(HELD_BY_ORDER_LINES_SQL, [variantId]);
    await levels.update({ productVariantId: variantId }, { stockOnHand: 0, stockAllocated: orders?.held ?? 0 });
    await this.variants.update(ctx, [{ id: variantId, trackInventory: GlobalFlag.TRUE }]);
  }

  async stopCounting(scope: TenantScope, variantId: string): Promise<void> {
    await this.variants.update(contextOf(scope), [{ id: variantId, trackInventory: GlobalFlag.FALSE }]);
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
    const variant = await this.connection.getRepository(contextOf(scope), ProductVariant).findOne({
      where: { id: variantId },
      select: { id: true, productId: true, trackInventory: true },
      loadEagerRelations: false,
    });
    return variant === null ? null : { productId: String(variant.productId), isCounted: isCounted(variant) };
  }

  async change(scope: TenantScope, variantId: string, change: number): Promise<void> {
    const levels = this.connection.getRepository(contextOf(scope), StockLevel);
    const { affected } = await levels.increment({ productVariantId: variantId }, 'stockOnHand', change);
    if (affected !== 1) throw new Error(`variant ${variantId} has ${String(affected)} stock rows`);
  }
}

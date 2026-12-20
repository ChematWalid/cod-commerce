import type { Order, ProductVariantService, RequestContext, StockLevelService } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { SaleableStockCheck } from '../../infrastructure/vendure/saleable-stock';

const ctx = {} as RequestContext;

describe('SaleableStockCheck.isSaleable', () => {
  it('checks only the lines that still hold units, so an oversold variant of a zeroed line does not refuse', async () => {
    // Arrange: line 1 was cancelled to 0 by Vendure and its variant is now oversold
    const saleableOf: Record<string, number> = { '1': -1, '2': 5 };
    const stockLevels = { lockStockLevelsForVariants: vi.fn() };
    const variants = {
      getSaleableStockLevel: vi.fn((_ctx: unknown, variant: { id: number }) => Promise.resolve(saleableOf[variant.id])),
    };
    const check = new SaleableStockCheck(
      stockLevels as unknown as StockLevelService,
      variants as unknown as ProductVariantService,
    );
    const order = {
      lines: [
        { productVariantId: 1, productVariant: { id: 1 }, quantity: 0 },
        { productVariantId: 2, productVariant: { id: 2 }, quantity: 1 },
      ],
    } as unknown as Order;

    // Act
    const saleable = await check.isSaleable(ctx, order);

    // Assert
    expect(saleable).toBe(true);
    expect(stockLevels.lockStockLevelsForVariants).toHaveBeenCalledWith(ctx, [2]);
  });
});

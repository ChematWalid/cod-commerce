import type { Order, ProductVariant, ProductVariantService, RequestContext, StockLevelService } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { SaleableStockCheck } from '../../infrastructure/vendure/saleable-stock';
import type { StockRowLocks } from '../../infrastructure/vendure/stock-row-locks';

const ctx = {} as RequestContext;
const variantsUnderLock = (over: object = {}) =>
  ({
    lockForOrder: (_ctx: unknown, ids: Iterable<string>) =>
      Promise.resolve(new Map([...ids].map((id) => [id, { id: Number(id), ...over } as ProductVariant]))),
  }) as unknown as StockRowLocks;

describe('SaleableStockCheck.isSaleable', () => {
  it('checks only the lines that still hold units, so an oversold variant of a zeroed line does not refuse', async () => {
    // Arrange: line 1 was cancelled to 0 by Vendure and its variant is now oversold
    const saleableOf: Record<string, number> = { '1': -1, '2': 5 };
    const variants = {
      getSaleableStockLevel: vi.fn((_ctx: unknown, variant: { id: number }) => Promise.resolve(saleableOf[variant.id])),
    };
    const check = new SaleableStockCheck(
      variantsUnderLock(),
      {} as StockLevelService,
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
  });

  it('checks the variant as it is under the lock, not as the order was read before', async () => {
    const getSaleableStockLevel = vi.fn((_ctx: unknown, { trackInventory }: { trackInventory: string }) =>
      Promise.resolve(trackInventory === 'TRUE' ? 0 : Number.MAX_SAFE_INTEGER),
    );
    const check = new SaleableStockCheck(
      variantsUnderLock({ trackInventory: 'TRUE' }),
      {} as StockLevelService,
      { getSaleableStockLevel } as unknown as ProductVariantService,
    );
    const readBeforeCounting = { id: 2, trackInventory: 'FALSE' };
    const order = { lines: [{ productVariantId: 2, productVariant: readBeforeCounting, quantity: 1 }] };

    const saleable = await check.isSaleable(ctx, order);

    expect(saleable).toBe(false);
  });
});

describe('SaleableStockCheck.shortagesOf', () => {
  interface Figures {
    readonly onHand: number;
    readonly allocated: number;
    readonly free: number;
  }

  const checkOver = (levels: Readonly<Record<string, Figures>>) => {
    const figuresOf = (id: number): Figures => levels[String(id)] ?? { onHand: 0, allocated: 0, free: 0 };
    const read = (figure: (level: Figures) => number) => (_ctx: unknown, variant: { id: number }) =>
      Promise.resolve(figure(figuresOf(variant.id)));
    const variants = {
      getFulfillableStockLevel: read(({ onHand }) => onHand),
      getSaleableStockLevel: read(({ free }) => free),
    };
    return new SaleableStockCheck(
      variantsUnderLock(),
      {
        getAvailableStock: (_ctx: unknown, id: number) => {
          const { onHand, allocated } = figuresOf(id);
          return Promise.resolve({ stockOnHand: onHand, stockAllocated: allocated });
        },
      } as unknown as StockLevelService,
      variants as unknown as ProductVariantService,
    );
  };
  const linesOf = (...units: (readonly [variantId: number, quantity: number])[]) =>
    ({
      lines: units.map(([id, quantity]) => ({
        productVariantId: id,
        quantity,
      })),
    }) as unknown as Order;
  const NOTHING = linesOf();

  it('sums the lines of one variant against the shelf', async () => {
    const shortages = await checkOver({ '2': { onHand: 1, allocated: 2, free: -1 } }).shortagesOf(
      ctx,
      linesOf([2, 1], [2, 1]),
      NOTHING,
    );

    expect(shortages).toEqual([{ variantId: 2, units: 1, takesOrdersWhenOut: false }]);
  });

  it('finds nothing short when the order holds its units and the shelf has them, however over-promised the rest is', async () => {
    const shortages = await checkOver({ '2': { onHand: 2, allocated: 5, free: -3 } }).shortagesOf(
      ctx,
      linesOf([2, 2]),
      NOTHING,
    );

    expect(shortages).toEqual([]);
  });

  it('counts the unheld units that another order holds, even with a full shelf', async () => {
    const shortages = await checkOver({ '2': { onHand: 2, allocated: 2, free: 0 } }).shortagesOf(
      ctx,
      linesOf([2, 2]),
      linesOf([2, 1]),
    );

    expect(shortages).toEqual([{ variantId: 2, units: 1, takesOrdersWhenOut: false }]);
  });

  it('covers what other orders hold besides the unheld units when the shelf is empty', async () => {
    const shortages = await checkOver({ '2': { onHand: 0, allocated: 1, free: -1 } }).shortagesOf(
      ctx,
      linesOf([2, 2]),
      linesOf([2, 2]),
    );

    expect(shortages).toEqual([{ variantId: 2, units: 3, takesOrdersWhenOut: false }]);
  });

  it('says which short variant takes orders when out', async () => {
    const check = checkOver({
      '1': { onHand: 0, allocated: 1, free: 999_999 },
      '2': { onHand: 0, allocated: 1, free: -1 },
    });

    const shortages = await check.shortagesOf(ctx, linesOf([1, 1], [2, 1]), NOTHING);

    expect(shortages.map(({ takesOrdersWhenOut }) => takesOrdersWhenOut)).toEqual([true, false]);
  });

  it('never finds an uncounted variant short', async () => {
    const check = checkOver({ '2': { onHand: Number.MAX_SAFE_INTEGER, allocated: 0, free: Number.MAX_SAFE_INTEGER } });

    const shortages = await check.shortagesOf(ctx, linesOf([2, 9]), linesOf([2, 9]));

    expect(shortages).toEqual([]);
  });
});

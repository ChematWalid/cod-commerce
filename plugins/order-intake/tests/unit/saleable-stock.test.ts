import type { Order, ProductVariant, ProductVariantService, RequestContext } from '@vendure/core';
import { describe, expect, it, vi } from 'vitest';
import { STOCK_REFUSAL_STEP } from '../../domain/constants';
import { SaleableStockCheck } from '../../infrastructure/vendure/saleable-stock';
import type { StockRowLocks } from '../../infrastructure/vendure/stock-row-locks';
import type { VariantStockRules } from '../../infrastructure/vendure/variant-stock-rules';

const ctx = {} as RequestContext;
const variantsUnderLock = (over: object = {}) =>
  ({
    lockForOrder: (_ctx: unknown, ids: Iterable<string>) =>
      Promise.resolve(
        new Map([...ids].map((id) => [id, { id: Number(id), deletedAt: null, ...over } as ProductVariant])),
      ),
  }) as unknown as StockRowLocks;
const rulesTakingOrdersWhenOutOf = (...ids: number[]) =>
  ({
    takesOrdersWhenOut: (_ctx: unknown, { id }: { id: number }) => Promise.resolve(ids.includes(id)),
  }) as unknown as VariantStockRules;

describe('SaleableStockCheck.isSaleable', () => {
  it('checks only the lines that still hold units, so an oversold variant of a zeroed line does not refuse', async () => {
    // Arrange: line 1 was cancelled to 0 by Vendure and its variant is now oversold
    const saleableOf: Record<string, number> = { '1': -1, '2': 5 };
    const variants = {
      getSaleableStockLevel: vi.fn((_ctx: unknown, variant: { id: number }) => Promise.resolve(saleableOf[variant.id])),
    };
    const check = new SaleableStockCheck(
      variantsUnderLock(),
      variants as unknown as ProductVariantService,
      rulesTakingOrdersWhenOutOf(),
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
      { getSaleableStockLevel } as unknown as ProductVariantService,
      rulesTakingOrdersWhenOutOf(),
    );
    const readBeforeCounting = { id: 2, trackInventory: 'FALSE' };
    const order = { lines: [{ productVariantId: 2, productVariant: readBeforeCounting, quantity: 1 }] };

    const saleable = await check.isSaleable(ctx, order);

    expect(saleable).toBe(false);
  });
});

describe('an order on an option removed while the order waited for its stock', () => {
  const order = { lines: [{ productVariantId: 2, productVariant: { id: 2, deletedAt: null }, quantity: 1 }] };
  const check = new SaleableStockCheck(
    variantsUnderLock({ deletedAt: new Date() }),
    { getSaleableStockLevel: () => Promise.resolve(Number.MAX_SAFE_INTEGER) } as unknown as ProductVariantService,
    rulesTakingOrdersWhenOutOf(),
  );

  it('is refused like one that is sold out, so the buyer gets a fresh quote', async () => {
    await expect(check.assertStillSaleable(ctx, order)).rejects.toMatchObject({ step: STOCK_REFUSAL_STEP });
  });

  it('is no reason to refuse an order placed before', async () => {
    expect(await check.isSaleable(ctx, order)).toBe(true);
  });
});

describe('SaleableStockCheck.shortagesOf', () => {
  interface Figures {
    readonly onHand: number;
    readonly free: number;
  }

  const checkOver = (levels: Readonly<Record<string, Figures>>) => {
    const figuresOf = (id: number): Figures => levels[String(id)] ?? { onHand: 0, free: 0 };
    const read = (figure: (level: Figures) => number) => (_ctx: unknown, variant: { id: number }) =>
      Promise.resolve(figure(figuresOf(variant.id)));
    const variants = {
      getFulfillableStockLevel: read(({ onHand }) => onHand),
      getSaleableStockLevel: read(({ free }) => free),
    };
    return new SaleableStockCheck(
      variantsUnderLock(),
      variants as unknown as ProductVariantService,
      rulesTakingOrdersWhenOutOf(1),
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
  const lockedVariants = new Map(['1', '2'].map((id) => [id, { id: Number(id) } as ProductVariant]));

  it('sums the lines of one variant against the shelf', async () => {
    const shortages = await checkOver({ '2': { onHand: 1, free: -1 } }).shortagesOf(ctx, {
      order: linesOf([2, 1], [2, 1]),
      unheld: NOTHING,
      variants: lockedVariants,
    });

    expect(shortages).toEqual([{ variantId: 2, units: 1, takesOrdersWhenOut: false }]);
  });

  it('finds nothing short when the order holds its units and the shelf has them, however over-promised the rest is', async () => {
    const shortages = await checkOver({ '2': { onHand: 2, free: -3 } }).shortagesOf(ctx, {
      order: linesOf([2, 2]),
      unheld: NOTHING,
      variants: lockedVariants,
    });

    expect(shortages).toEqual([]);
  });

  it('counts the unheld units that another order holds, even with a full shelf', async () => {
    const shortages = await checkOver({ '2': { onHand: 2, free: 0 } }).shortagesOf(ctx, {
      order: linesOf([2, 2]),
      unheld: linesOf([2, 1]),
      variants: lockedVariants,
    });

    expect(shortages).toEqual([{ variantId: 2, units: 1, takesOrdersWhenOut: false }]);
  });

  it('covers what other orders hold besides the unheld units when the shelf is empty', async () => {
    const shortages = await checkOver({ '2': { onHand: 0, free: -1 } }).shortagesOf(ctx, {
      order: linesOf([2, 2]),
      unheld: linesOf([2, 2]),
      variants: lockedVariants,
    });

    expect(shortages).toEqual([{ variantId: 2, units: 3, takesOrdersWhenOut: false }]);
  });

  it('says which short variant takes orders when out', async () => {
    const check = checkOver({
      '1': { onHand: 0, free: 999_999 },
      '2': { onHand: 0, free: -1 },
    });

    const shortages = await check.shortagesOf(ctx, {
      order: linesOf([1, 1], [2, 1]),
      unheld: NOTHING,
      variants: lockedVariants,
    });

    expect(shortages.map(({ takesOrdersWhenOut }) => takesOrdersWhenOut)).toEqual([true, false]);
  });

  it('never finds an uncounted variant short', async () => {
    const check = checkOver({ '2': { onHand: Number.MAX_SAFE_INTEGER, free: Number.MAX_SAFE_INTEGER } });

    const shortages = await check.shortagesOf(ctx, {
      order: linesOf([2, 9]),
      unheld: linesOf([2, 9]),
      variants: lockedVariants,
    });

    expect(shortages).toEqual([]);
  });
});

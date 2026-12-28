import { describe, expect, it } from 'vitest';
import { lineStockOf, type OrderedVariantFigures } from '../../domain/order-line-stock';
import { unitsMissingToLeave } from '../../domain/stock-shortage';

const STOPS_WHEN_OUT = 0;
const SELLS_WHEN_OUT = -1_000_000;
const figures = (change: Partial<OrderedVariantFigures>): OrderedVariantFigures => ({
  codOrderId: '9007199254740993',
  variantId: '7',
  needed: 5,
  unheld: 0,
  onShelf: 5,
  free: 0,
  isShort: false,
  ...change,
});

describe('the units missing before goods can leave', () => {
  it.each([
    ['held, and on the shelf', { needed: 5, unheld: 0, onShelf: 5, sellable: -5 }, 0],
    ['held, but the shelf was counted lower', { needed: 5, unheld: 0, onShelf: 3, sellable: -2 }, 2],
    ['partly held, the rest is held by another order', { needed: 2, unheld: 1, onShelf: 2, sellable: 0 }, 1],
    ['not held, and free', { needed: 2, unheld: 2, onShelf: 4, sellable: 2 }, 0],
    ['not held, on an empty shelf other orders wait for', { needed: 2, unheld: 2, onShelf: 0, sellable: -1 }, 3],
  ])('%s', (_case, stock, missing) => {
    expect(unitsMissingToLeave(stock)).toBe(missing);
  });
});

describe('the stock of one product an order still has to send', () => {
  it('of two orders of 5 on a shelf of 5, each is short and each can leave first', () => {
    const line = lineStockOf(figures({ free: -5, isShort: true }), STOPS_WHEN_OUT);

    expect(line).toMatchObject({ isShort: true, canLeave: true, available: 0, sellsWhenOut: false });
  });

  it('once the other one left, the second can not leave', () => {
    const line = lineStockOf(figures({ onShelf: 0, free: -5, isShort: true }), STOPS_WHEN_OUT);

    expect(line).toMatchObject({ isShort: true, canLeave: false });
  });

  it('a product that sells when out is still short, and leaves', () => {
    const line = lineStockOf(figures({ onShelf: 0, free: -5, isShort: true }), SELLS_WHEN_OUT);

    expect(line).toMatchObject({ isShort: true, canLeave: true, sellsWhenOut: true });
  });

  it('counts the units the order holds itself as available to it', () => {
    const line = lineStockOf(figures({ onShelf: 8, free: 3 }), STOPS_WHEN_OUT);

    expect(line).toMatchObject({ isShort: false, canLeave: true, available: 8 });
  });
});

import { describe, expect, it } from 'vitest';
import { exchangeCreditOf, type PricedGoods } from '../../domain/credit';
import type { ChosenUnits } from '../../domain/units';

const PAID = { id: '1', quantity: 2, total: 3_000 };
const OTHER = { id: '2', quantity: 1, total: 1_000 };
const GIFT = { id: '3', quantity: 1, total: 0 };
/** Goods worth 4,000. */
const items = [PAID, OTHER, GIFT];
const unit = (itemId: string, quantity = 1) => ({ itemId, quantity });
const packed = (componentId: string, quantity = 1) => ({ itemId: '9', componentId, quantity });

const creditsInTurn = (goods: PricedGoods, parts: readonly (readonly ChosenUnits[])[]): number[] =>
  parts.map((part, at) => exchangeCreditOf(goods, part, parts.slice(0, at).flat()));
const sumOf = (credits: readonly number[]): number => credits.reduce((sum, credit) => sum + credit, 0);

describe('the credit of goods given back (D5319)', () => {
  it('is their price after line offers when the order had no other discount', () => {
    expect(exchangeCreditOf({ items, discountTotal: 0 }, [unit('1', 2)])).toBe(3_000);
    expect(exchangeCreditOf({ items, discountTotal: 0 }, [unit('1'), unit('2')])).toBe(2_500);
  });

  it('takes off their share of the order-wide discounts, rounded down', () => {
    // 1,500 of 4,000 with 3,667 paid: 1,375.125.
    expect(exchangeCreditOf({ items, discountTotal: 333 }, [unit('1')])).toBe(1_375);
  });

  it('is exactly what was paid for the goods when everything comes back', () => {
    const everything = [unit('1', 2), unit('2'), unit('3')];
    for (const discountTotal of [0, 1, 333, 3_999, 4_000]) {
      expect(exchangeCreditOf({ items, discountTotal }, everything)).toBe(4_000 - discountTotal);
    }
  });

  it('is 0 for a gift, and for an order whose goods were all worth nothing', () => {
    expect(exchangeCreditOf({ items, discountTotal: 333 }, [unit('3')])).toBe(0);
    expect(exchangeCreditOf({ items: [GIFT], discountTotal: 0 }, [unit('3')])).toBe(0);
    expect(exchangeCreditOf({ items: [], discountTotal: 0 }, [])).toBe(0);
  });

  it('credits in parts exactly what the goods cost together, whatever was taken off', () => {
    const parts = [[unit('1')], [unit('1')], [unit('2')], [unit('3')]];
    for (let discountTotal = 0; discountTotal <= 4_000; discountTotal += 7) {
      expect(sumOf(creditsInTurn({ items, discountTotal }, parts))).toBe(4_000 - discountTotal);
    }
  });

  it('stays exact where the product of two amounts passes what a number holds', () => {
    const large = [{ id: '1', quantity: 3, total: 2_100_000_003 }];
    expect(exchangeCreditOf({ items: large, discountTotal: 1 }, [unit('1', 3)])).toBe(2_100_000_002);
  });
});

describe('the credit of single products of a pack (D6720)', () => {
  const SHIRT = { id: '91', quantity: 1, total: 1_600 };
  const CAP = { id: '92', quantity: 1, total: 800 };
  const pack = { items: [SHIRT, CAP], discountTotal: 0 };
  const three = { items: [{ id: '91', quantity: 3, total: 100 }], discountTotal: 0 };

  it('is the share of each, in whatever order they come back', () => {
    expect(creditsInTurn(pack, [[packed('92')], [packed('91')]])).toEqual([800, 1_600]);
    expect(creditsInTurn(pack, [[packed('91')], [packed('92')]])).toEqual([1_600, 800]);
  });

  it.each([
    [
      [1, 1, 1],
      [33, 33, 34],
    ],
    [
      [1, 2],
      [33, 67],
    ],
    [
      [2, 1],
      [66, 34],
    ],
    [[3], [100]],
  ])('gives the last unit the rest: %j of three that share 100', (quantities, credits) => {
    expect(
      creditsInTurn(
        three,
        quantities.map((quantity) => [packed('91', quantity)]),
      ),
    ).toEqual(credits);
  });

  it('adds up to what was paid with a discount on the order, split any way', () => {
    const goods = {
      items: [SHIRT, CAP, { id: '93', quantity: 3, total: 100 }, { id: '1', quantity: 2, total: 1_001 * 2 }],
      discountTotal: 451,
    };
    const splits = [
      [[packed('91')], [packed('93', 2), unit('1')], [packed('92')], [packed('93'), unit('1')]],
      [[packed('93')], [packed('93')], [packed('93')], [unit('1', 2), packed('92')], [packed('91')]],
      [
        [unit('1'), packed('91'), packed('93')],
        [unit('1'), packed('92'), packed('93', 2)],
      ],
    ];

    for (const parts of splits) {
      const credits = creditsInTurn(goods, parts);
      expect(credits.every((credit) => credit >= 0)).toBe(true);
      expect(sumOf(credits)).toBe(4_502 - 451);
    }
  });
});

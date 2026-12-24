import { describe, expect, it } from 'vitest';
import { exchangeCreditOf } from '../../domain/credit';

const PAID = { id: '1', quantity: 2, unitPrice: 1_500 };
const OTHER = { id: '2', quantity: 1, unitPrice: 1_000 };
const GIFT = { id: '3', quantity: 1, unitPrice: 0 };
/** Goods worth 4,000. */
const items = [PAID, OTHER, GIFT];
const unit = (itemId: string, quantity = 1) => ({ itemId, quantity });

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

  it('never credits more in parts than the goods cost together', () => {
    const parts = [[unit('1')], [unit('1')], [unit('2')], [unit('3')]];
    for (let discountTotal = 0; discountTotal <= 4_000; discountTotal += 7) {
      const credited = parts.reduce((sum, part) => sum + exchangeCreditOf({ items, discountTotal }, part), 0);
      expect(credited).toBeLessThanOrEqual(4_000 - discountTotal);
    }
  });

  it('stays exact where the product of two amounts passes what a number holds', () => {
    const large = [{ id: '1', quantity: 3, unitPrice: 700_000_001 }];
    expect(exchangeCreditOf({ items: large, discountTotal: 1 }, [unit('1', 3)])).toBe(2_100_000_002);
  });
});

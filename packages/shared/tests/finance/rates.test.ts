import { describe, expect, it } from 'vitest';
import { confirmationRateOf, deliveryRateOf, wholePercentOf, wholeQuotientOf } from '../../src/index';

describe('a whole percent', () => {
  it.each([
    [4_000, 8_820, 45],
    [1, 200, 1],
    [1, 201, 0],
    [25, 1_000, 3],
    [-25, 1_000, -3],
    [-1, 1_000, 0],
    [0, 7, 0],
    [3, 2, 150],
  ])('%i of %i is %i', (part, whole, percent) => {
    expect(wholePercentOf(part, whole)).toBe(percent);
  });
});

describe('a whole quotient', () => {
  it.each([
    [5_420, 1, 5_420],
    [5, 2, 3],
    [-5, 2, -3],
    [-20_001, 3, -6_667],
  ])('%i shared by %i is %i', (amount, by, quotient) => {
    expect(wholeQuotientOf(amount, by)).toBe(quotient);
  });
});

describe('the rates of success', () => {
  it('count the delivered among the ended, and the confirmed among the placed', () => {
    expect(deliveryRateOf({ delivered: 1, cameBack: 1 })).toEqual({ percent: 50, of: 2, count: 1 });
    expect(confirmationRateOf({ confirmed: 3, all: 4 })).toEqual({ percent: 75, of: 4, count: 3 });
  });

  it('are 0 when all failed, and nothing when none was tried', () => {
    expect(deliveryRateOf({ delivered: 0, cameBack: 2 })).toEqual({ percent: 0, of: 2, count: 0 });
    expect(deliveryRateOf({ delivered: 0, cameBack: 0 })).toBeNull();
    expect(confirmationRateOf({ confirmed: 0, all: 0 })).toBeNull();
  });
});

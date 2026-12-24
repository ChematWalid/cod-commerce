import { MAX_DELIVERY_PRICE } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { ratesOf } from '../../domain/rates';
import { PROVINCES } from '../../../carriers/tests/fixtures/adapter-kit/places';

const fee = (wilayaID: number, home: unknown, stopdesk: unknown) => ({ wilayaID, home, stopdesk });

describe("the carrier's prices", () => {
  it('prices a wilaya, and a new one as the wilaya its communes came from', () => {
    // Act
    const { rates, unreadable } = ratesOf([fee(16, '400', '250'), fee(28, '700', '450')], PROVINCES);

    // Assert
    expect(rates).toEqual([
      { provinceCode: '16', codeOns: null, home: 400, desk: 250 },
      { provinceCode: '28', codeOns: null, home: 700, desk: 450 },
      { provinceCode: '68', codeOns: null, home: 700, desk: 450 },
    ]);
    expect(unreadable).toBe(0);
  });

  it('never sells a free desk: 0 takes the home price (D5703)', () => {
    // Act
    const read = ratesOf([fee(16, '400', '0')], PROVINCES);

    // Assert
    expect(read).toEqual({ rates: [{ provinceCode: '16', codeOns: null, home: 400, desk: 400 }], unreadable: 0 });
  });

  it('reports a desk price it cannot read, and takes the home price', () => {
    // Act
    const read = ratesOf([fee(16, '400', '250.00')], PROVINCES);

    // Assert
    expect(read).toEqual({ rates: [{ provinceCode: '16', codeOns: null, home: 400, desk: 400 }], unreadable: 1 });
  });

  it.each(['0', '', null, '12.5', -4, MAX_DELIVERY_PRICE + 1])('gives no row for the home price %j', (home) => {
    // Act
    const read = ratesOf([fee(16, home, '250')], PROVINCES);

    // Assert
    expect(read).toEqual({ rates: [], unreadable: 1 });
  });
});

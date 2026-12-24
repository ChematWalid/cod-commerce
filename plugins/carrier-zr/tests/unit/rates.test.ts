import { describe, expect, it } from 'vitest';
import { ratesOf } from '../../domain/rates';
import { TerritoryIndex } from '../../domain/territories';
import { guid } from '../fixtures/fake-zr';
import { commune, PROVINCES, TERRITORIES } from '../fixtures/places';

const price = (id: number, home: unknown, desk: unknown = null) => ({
  toTerritoryId: guid(id),
  deliveryPrices: [
    { deliveryType: 'home', price: home },
    { deliveryType: 'pickup-point', price: desk },
    { deliveryType: 'return', price: 0 },
  ],
});
const read = (rates: ReturnType<typeof price>[], territories = TERRITORIES) =>
  ratesOf(rates, new TerritoryIndex(territories), PROVINCES);

describe('ratesOf', () => {
  it("keeps the wilaya's own price and the communes' apart, and reads no price of a return", () => {
    expect(read([price(16, 400, 250), price(1630, 450)])).toEqual({
      rates: [
        { provinceCode: '16', codeOns: null, home: 400, desk: 250 },
        { provinceCode: '16', codeOns: 1630, home: 450, desk: 250 },
      ],
      unmatched: 0,
      unreadable: 0,
    });
  });

  it("prices a wilaya without a price of its own at its communes' highest", () => {
    expect(read([price(1601, 300), price(1630, 350, 200)]).rates[0]).toEqual({
      ...{ provinceCode: '16', codeOns: null },
      ...{ home: 350, desk: 200 },
    });
  });

  it("asks home's price for a desk without one, and prices nothing without a home price", () => {
    expect(read([price(6, 700)]).rates).toEqual([{ provinceCode: '06', codeOns: null, home: 700, desk: 700 }]);
    expect(read([price(6, null, 300)]).rates).toEqual([]);
  });

  it('believes no desk price where the carrier says it has no desk', () => {
    // Arrange
    const deskless = { hasHomeDelivery: true, hasPickupPoint: false };
    const territories = TERRITORIES.map((place) =>
      place.id === guid(1630) ? { ...place, delivery: deskless } : place,
    );

    // Act
    const { rates } = read([price(16, 400, 250), price(1630, 450, 10)], territories);

    // Assert
    expect(rates[1]).toMatchObject({ codeOns: 1630, desk: 250 });
  });

  it.each([0, -5, 4.5, '450', undefined, 10_000_000_000])('counts %j as unreadable, never as a price', (bad) => {
    // Act
    const { rates, unreadable } = read([price(6, 700, 400), price(640, bad, 300)]);

    // Assert
    expect(unreadable).toBe(1);
    expect(rates.find(({ codeOns }) => codeOns === 640)).toMatchObject({ home: 700, desk: 300 });
  });

  it('counts a commune it does not find once, and prices a moved one under its present wilaya of ours', () => {
    // Arrange
    const twice = [...TERRITORIES, commune(1631, 16, 'Bab-Ezzouar')];

    // Act and assert
    expect(read([price(16, 400), price(1630, 450)], twice)).toMatchObject({ unmatched: 1, rates: [{ home: 400 }] });
    expect(read([price(28, 600), price(2820, 900)]).rates).toEqual([
      { provinceCode: '28', codeOns: null, home: 600, desk: 600 },
      { provinceCode: '68', codeOns: null, home: 600, desk: 600 },
      { provinceCode: '68', codeOns: 2820, home: 900, desk: 600 },
    ]);
  });
});

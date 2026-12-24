import { describe, expect, it } from 'vitest';
import { carrierWilayasOf, nameKey } from '../src/carriers/place-match';

describe('nameKey', () => {
  it.each([
    ['Béjaïa', 'BEJAIA'],
    ['Aït R’zine', 'Ait-Rzine'],
    ["M'Sila", 'M sila'],
    ['B. B. Arreridj', 'B B Arreridj'],
  ])('reads %s and %s as one name', (ours, theirs) => {
    expect(nameKey(ours)).toBe(nameKey(theirs));
  });

  it('keeps two different names apart', () => {
    expect(nameKey('Alger Centre')).not.toBe(nameKey('Alger'));
  });
});

describe('carrierWilayasOf', () => {
  it('names the present wilaya first, then the one a moved commune came from', () => {
    // Act
    const moved = carrierWilayasOf({ provinceCode: '68', codeOns: 2820 });
    const stayed = carrierWilayasOf({ provinceCode: '01', codeOns: 101 });

    // Assert
    expect([moved, stayed]).toEqual([[68, 28], [1]]);
  });
});

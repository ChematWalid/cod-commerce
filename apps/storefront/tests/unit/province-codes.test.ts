import { describe, expect, it } from 'vitest';
import { ProvinceListShapeError, provinceCodesOf } from '../../src/store-api/province-codes';

describe('province codes of a cached province list', () => {
  it('reads every code of the list', () => {
    // Arrange
    const body = JSON.stringify([
      { id: '01', code: '01', name: 'Adrar' },
      { id: '69', code: '69', name: 'Wilaya 69' },
    ]);
    // Act
    const codes = provinceCodesOf(body);
    // Assert
    expect([...codes]).toEqual(['01', '69']);
  });

  it('answers no code for an empty list', () => {
    expect(provinceCodesOf('[]').size).toBe(0);
  });

  it.each(['{"code":"16"}', '[{"id":"16"}]', '[{"code":16}]', '[null]', 'not json'])(
    'refuses %s as a province list',
    (body) => {
      expect(() => provinceCodesOf(body)).toThrow(ProvinceListShapeError);
    },
  );
});

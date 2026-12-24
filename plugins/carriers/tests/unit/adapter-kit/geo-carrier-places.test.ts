import type { Province, WilayaCode } from '@cod/shared';
import { describe, expect, it } from 'vitest';
import { GeoCarrierPlaces } from '../../../infrastructure/adapter-kit/geo-carrier-places';

const provinceOf = (code: WilayaCode, name: string): Province => ({
  id: code,
  code,
  name,
  arabicName: name,
  names: [],
  towns: [],
});
const PROVINCES = [provinceOf('06', 'Béjaïa'), provinceOf('16', 'Alger')];

describe('GeoCarrierPlaces', () => {
  it('answers a wilaya with its communes, all of them, and undefined for an unknown code', async () => {
    // Arrange
    const [first] = PROVINCES;
    const places = new GeoCarrierPlaces({
      list: () => Promise.resolve(PROVINCES.map((province) => ({ ...province, towns: undefined }))),
      byCode: (code) => Promise.resolve(PROVINCES.find((province) => province.code === code) ?? (first as never)),
    });

    // Act and assert
    expect(await places.provinceOf('06')).toEqual(first);
    expect(await places.provinceOf('99')).toBeUndefined();
    expect(await places.all()).toEqual(PROVINCES);
  });
});

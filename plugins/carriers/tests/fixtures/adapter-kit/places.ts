import type { Province, Town, WilayaCode } from '@cod/shared';
import type { CarrierPlaces } from '../../../domain/ports/carrier-places.port';

export const townOf = (provinceCode: WilayaCode, codeOns: number, name: string): Town => ({
  id: String(codeOns),
  provinceCode,
  codeOns,
  name,
  arabicName: name,
  names: [],
  isStopdesk: true,
  isHomeDelivery: true,
});

export const provinceOf = (code: WilayaCode, name: string, towns: Town[]): Province => ({
  id: code,
  code,
  name,
  arabicName: name,
  names: [],
  towns,
});

/** Alger, Béjaïa, and Bou Saâda, which law 26-06 took out of M'Sila (28). */
export const PROVINCES: readonly Province[] = [
  provinceOf('06', 'Béjaïa', [townOf('06', 601, 'Béjaïa'), townOf('06', 640, 'Aït R’zine')]),
  provinceOf('16', 'Alger', [townOf('16', 1601, 'Alger Centre'), townOf('16', 1630, 'Bab Ezzouar')]),
  provinceOf('28', "M'Sila", [townOf('28', 2801, "M'Sila")]),
  provinceOf('68', 'Bou Saâda', [townOf('68', 2820, 'Bou Saâda')]),
];

export const PLACES: CarrierPlaces = {
  provinceOf: (code) => Promise.resolve(PROVINCES.find((province) => province.code === code)),
  all: () => Promise.resolve(PROVINCES),
};
